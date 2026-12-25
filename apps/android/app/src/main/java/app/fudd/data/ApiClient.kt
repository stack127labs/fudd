package app.fudd.data

import app.fudd.logic.Address
import app.fudd.logic.EventLines
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.File
import java.io.IOException
import java.time.YearMonth
import java.util.concurrent.TimeUnit

/** An error to show in the toast, as one short sentence. */
open class ApiException(message: String) : Exception(message)

/**
 * The server said `401 unauthorized`: the session no longer works. The token is already
 * forgotten and the app is on its way to Connect, so this shows no toast.
 */
class SignedOutException : ApiException("Sign in first.")

/** What the server's change stream says. */
enum class ServerEvent {
    /** The stream is open. Changes made before this moment were not seen, so reload. */
    Connected,

    /** Some app (this one, the web app or MCP) changed the data. */
    Changed,
}

const val CANT_REACH = "Can't reach the server."
const val SOMETHING_WRONG = "Something went wrong."
const val NOT_FUDD = "That address is not a fudd server."
const val FINISH_SETUP = "Finish setup in the browser first."

/** A newer build of the app, from one of the two places that publish one. */
interface BuildSource {
    /** The newest published build, or null when there is none or the place does not answer. */
    suspend fun latestBuild(): AppBuild?

    /**
     * Saves the published APK to [target], reporting progress from 0 to 1. [sizeBytes] is the
     * published size: a download that is not exactly that long is stopped and deleted.
     */
    suspend fun downloadBuild(target: File, sizeBytes: Long, onProgress: (Float) -> Unit)
}

/** A successful sign-in on the Connect screen. */
data class Connected(val address: String, val token: String, val currency: String?)

/**
 * Thin client for docs/api.md. Every failure becomes an [ApiException] with a toast-ready message.
 * The address and token are read from [session] on every request, so they can change at run time.
 */
class ApiClient(private val session: Session) : BuildSource {

    /**
     * Redirects are not followed: a redirect would send the sign-in key or the token's request
     * on to wherever the answer points, which may be another host or plain http.
     */
    private val http = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .callTimeout(20, TimeUnit.SECONDS)
        .build()

    /** A whole APK needs more time than one small request. */
    private val downloads = http.newBuilder()
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(10, TimeUnit.MINUTES)
        .build()

    /**
     * The change stream stays open. The server sends something every 25 seconds,
     * so a minute of silence means the connection is dead.
     */
    private val streams = http.newBuilder()
        .readTimeout(60, TimeUnit.SECONDS)
        .callTimeout(0, TimeUnit.SECONDS)
        .build()

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = false
    }

    private val jsonType = "application/json; charset=utf-8".toMediaType()

    /**
     * The Connect screen: `GET /api/session` at [addressInput], then `POST /api/sign-in`.
     * Throws an [ApiException] with the toast to show.
     */
    suspend fun connect(addressInput: String, password: String): Connected = withContext(Dispatchers.IO) {
        val address = Address.clean(addressInput)
        val root = address.toHttpUrlOrNull() ?: throw ApiException(CANT_REACH)
        val (code, text) = send(Request.Builder().url(root.at("api/session")).header("Accept", "application/json").build())
        val info = if (code == 200) decodeOrNull<SessionInfo>(text) else null
        if (info == null) {
            // A server error is fudd's own sentence, or a proxy in front with fudd not running.
            // Any other answer (a web page, a 404) is not from fudd.
            throw ApiException(if (code in 500..599) serverMessage(text) ?: CANT_REACH else NOT_FUDD)
        }
        if (!info.setup) throw ApiException(FINISH_SETUP)

        val body = json.encodeToString(SignInBody(password = password, app = "android"))
        val (signInCode, signInText) = send(
            Request.Builder()
                .url(root.at("api/sign-in"))
                .header("Accept", "application/json")
                .post(body.toRequestBody(jsonType))
                .build(),
        )
        if (signInCode !in 200..299) throw ApiException(serverMessage(signInText) ?: SOMETHING_WRONG)
        val token = decodeOrNull<SignInResponse>(signInText)?.token?.takeIf { it.isNotBlank() }
            ?: throw ApiException(NOT_FUDD)
        Connected(address, token, info.currency)
    }

    /** `POST /api/sign-out` for [token]. Quiet: the app forgets the token whatever happens. */
    suspend fun signOut(address: String, token: String) {
        withContext(Dispatchers.IO) {
            val root = address.toHttpUrlOrNull() ?: return@withContext
            val request = Request.Builder()
                .url(root.at("api/sign-out"))
                .header("Authorization", "Bearer $token")
                .post(ByteArray(0).toRequestBody(null))
                .build()
            try {
                http.newCall(request).execute().close()
            } catch (_: IOException) {
                // Nothing to show: the token is forgotten on the phone either way.
            }
        }
    }

    /** `GET /api/session` for the signed-in server, for its currency. Null when it does not answer. */
    suspend fun sessionInfo(): SessionInfo? = withContext(Dispatchers.IO) {
        val s = session.current
        val root = s.address.toHttpUrlOrNull() ?: return@withContext null
        val request = Request.Builder().url(root.at("api/session")).header("Accept", "application/json")
        s.token?.let { request.header("Authorization", "Bearer $it") }
        try {
            http.newCall(request.build()).execute().use { resp ->
                if (resp.code == 200) decodeOrNull<SessionInfo>(resp.body.string()) else null
            }
        } catch (_: IOException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    suspend fun categories(): List<Category> =
        json.decodeFromString<CategoriesResponse>(call("GET", "api/categories")).categories

    suspend fun createCategory(name: String, emoji: String, color: String): Category =
        json.decodeFromString(call("POST", "api/categories", body = json.encodeToString(CategoryBody(name, emoji, color))))

    suspend fun updateCategory(id: String, name: String, emoji: String, color: String): Category =
        json.decodeFromString(call("PATCH", "api/categories/$id", body = json.encodeToString(CategoryBody(name, emoji, color))))

    suspend fun deleteCategory(id: String) {
        call("DELETE", "api/categories/$id")
    }

    suspend fun payments(month: YearMonth, tz: String): List<Payment> =
        json.decodeFromString<PaymentsResponse>(
            call("GET", "api/payments", query = mapOf("month" to month.toString(), "tz" to tz)),
        ).payments

    suspend fun createPayment(amountMinor: Long, categoryId: String, note: String, paidAt: String?): Payment =
        json.decodeFromString(
            call("POST", "api/payments", body = json.encodeToString(PaymentBody(amountMinor, categoryId, note, paidAt))),
        )

    suspend fun updatePayment(id: String, amountMinor: Long, categoryId: String, note: String, paidAt: String): Payment =
        json.decodeFromString(
            call("PATCH", "api/payments/$id", body = json.encodeToString(PaymentBody(amountMinor, categoryId, note, paidAt))),
        )

    suspend fun deletePayment(id: String) {
        call("DELETE", "api/payments/$id")
    }

    suspend fun summary(month: YearMonth, tz: String): Summary =
        json.decodeFromString(call("GET", "api/summary", query = mapOf("month" to month.toString(), "tz" to tz)))

    /** The build published on this person's own server. Only while signed in. */
    override suspend fun latestBuild(): AppBuild? = withContext(Dispatchers.IO) {
        val request = buildRequest() ?: return@withContext null
        try {
            http.newCall(request).execute().use { resp ->
                if (resp.code == 200) decodeOrNull<AppBuild>(resp.body.string()) else null
            }
        } catch (_: IOException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    override suspend fun downloadBuild(target: File, sizeBytes: Long, onProgress: (Float) -> Unit) {
        val request = buildRequest("/apk") ?: throw ApiException(CANT_REACH)
        download(downloads, request, target, sizeBytes, onProgress)
    }

    /**
     * The server's change stream (`GET /api/events`). Stays open until the collector stops;
     * ends with an [IOException] when the connection fails or the server refuses.
     */
    fun events(): Flow<ServerEvent> = callbackFlow {
        val s = session.current
        val root = s.address.toHttpUrlOrNull() ?: throw IOException("No server address.")
        val token = s.token ?: throw IOException("Signed out.")
        val request = Request.Builder()
            .url(root.at("api/events"))
            .header("Authorization", "Bearer $token")
            .header("Accept", "text/event-stream")
            .build()
        val call = streams.newCall(request)
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                close(e)
            }

            override fun onResponse(call: Call, response: Response) {
                try {
                    response.use { resp ->
                        if (resp.code == 401) {
                            signedOutIf(resp.body.string(), token)
                            throw IOException("Signed out.")
                        }
                        if (resp.code != 200) throw IOException("Status ${resp.code}")
                        val lines = EventLines()
                        val source = resp.body.source()
                        while (true) {
                            val line = source.readUtf8Line() ?: break
                            when (lines.feed(line)) {
                                "ready" -> trySend(ServerEvent.Connected)
                                "changed" -> trySend(ServerEvent.Changed)
                            }
                        }
                    }
                    close(IOException("The stream ended."))
                } catch (e: Exception) {
                    close(e)
                }
            }
        })
        awaitClose { call.cancel() }
    }

    private fun buildRequest(suffix: String = ""): Request? {
        val s = session.current
        val root = s.address.toHttpUrlOrNull() ?: return null
        val token = s.token ?: return null
        return Request.Builder()
            .url(root.at("api/app/android$suffix"))
            .header("Authorization", "Bearer $token")
            .build()
    }

    private suspend fun call(
        method: String,
        path: String,
        query: Map<String, String> = emptyMap(),
        body: String? = null,
    ): String = withContext(Dispatchers.IO) {
        val s = session.current
        val token = s.token ?: throw SignedOutException()
        val root = s.address.toHttpUrlOrNull() ?: throw ApiException(CANT_REACH)
        val url = root.newBuilder().apply {
            addPathSegments(path)
            query.forEach { (k, v) -> addQueryParameter(k, v) }
        }.build()
        val request = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
            .method(method, body?.toRequestBody(jsonType))
            .build()
        val (code, text) = send(request)
        if (code in 200..299) return@withContext text
        if (code == 401) signedOutIf(text, token)
        throw ApiException(serverMessage(text) ?: SOMETHING_WRONG)
    }

    /** A `401 unauthorized` forgets [token] (if it is still the one in use) and ends the call quietly. */
    private fun signedOutIf(text: String, token: String) {
        if (errorCode(text) != "unauthorized") return
        session.forget(only = token)
        throw SignedOutException()
    }

    /** Runs [request]; no answer at all becomes [CANT_REACH]. */
    private fun send(request: Request): Pair<Int, String> = try {
        http.newCall(request).execute().use { it.code to it.body.string() }
    } catch (_: IOException) {
        throw ApiException(CANT_REACH)
    } catch (_: IllegalArgumentException) {
        throw ApiException(CANT_REACH)
    }

    private fun serverMessage(text: String): String? =
        decodeOrNull<ErrorBody>(text)?.error?.message?.takeIf { it.isNotBlank() }

    private fun errorCode(text: String): String? = decodeOrNull<ErrorBody>(text)?.error?.code

    private inline fun <reified T> decodeOrNull(text: String): T? = try {
        json.decodeFromString<T>(text)
    } catch (_: IllegalArgumentException) {
        null
    }
}

/** [this] with [path] ("api/session") added to its own path, so a server under a sub-path works. */
internal fun HttpUrl.at(path: String): HttpUrl = newBuilder().addPathSegments(path).build()

/** No build of the app is anywhere near this big. A bigger one is not downloaded. */
internal const val MAX_APK_BYTES = 200L * 1024 * 1024

/**
 * Saves the APK that [request] answers with to [target], reporting progress from 0 to 1.
 * Stops as soon as the answer is longer than [sizeBytes], the published size, so a wrong or
 * hostile server cannot fill the phone. Whatever goes wrong, nothing is left in [target].
 */
internal suspend fun download(
    client: OkHttpClient,
    request: Request,
    target: File,
    sizeBytes: Long,
    onProgress: (Float) -> Unit,
): Unit = withContext(Dispatchers.IO) {
    if (sizeBytes <= 0 || sizeBytes > MAX_APK_BYTES) throw ApiException(SOMETHING_WRONG)
    var whole = false
    try {
        client.newCall(request).execute().use { resp ->
            if (resp.code != 200) throw ApiException(SOMETHING_WRONG)
            val announced = resp.body.contentLength()
            if (announced >= 0 && announced != sizeBytes) throw ApiException(SOMETHING_WRONG)
            resp.body.byteStream().use { input ->
                target.outputStream().use { out ->
                    val buffer = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        ensureActive()
                        val n = input.read(buffer)
                        if (n < 0) break
                        done += n
                        if (done > sizeBytes) throw ApiException(SOMETHING_WRONG)
                        out.write(buffer, 0, n)
                        onProgress((done.toFloat() / sizeBytes).coerceIn(0f, 1f))
                    }
                    if (done != sizeBytes) throw ApiException(SOMETHING_WRONG)
                }
            }
        }
        whole = true
    } catch (_: IOException) {
        throw ApiException(CANT_REACH)
    } finally {
        if (!whole) target.delete()
    }
}

/** Any non-API failure (for example bad JSON) becomes the generic sentence. */
fun Throwable.toastMessage(): String? = when (this) {
    is SignedOutException -> null
    is ApiException -> message ?: SOMETHING_WRONG
    is IOException -> CANT_REACH
    else -> SOMETHING_WRONG
}
