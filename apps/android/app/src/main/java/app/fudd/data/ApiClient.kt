package app.fudd.data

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
class ApiException(message: String) : Exception(message)

/** What the server's change stream says. */
enum class ServerEvent {
    /** The stream is open. Changes made before this moment were not seen, so reload. */
    Connected,

    /** Some app (this one, the web app or MCP) changed the data. */
    Changed,
}

const val CANT_REACH = "Can't reach the server."
const val SOMETHING_WRONG = "Something went wrong."

/** Thin client for docs/api.md. Every failure becomes an [ApiException] with a toast-ready message. */
class ApiClient(baseUrl: String, private val token: String) {

    private val base: HttpUrl? = baseUrl.trim().trimEnd('/').toHttpUrlOrNull()

    private val http = OkHttpClient.Builder()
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

    /** The newest published build, or null when there is none or the server cannot be reached. */
    suspend fun latestBuild(): AppBuild? = withContext(Dispatchers.IO) {
        val request = buildRequest() ?: return@withContext null
        try {
            http.newCall(request).execute().use { resp ->
                if (resp.code == 200) json.decodeFromString<AppBuild>(resp.body.string()) else null
            }
        } catch (_: IOException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    /** Saves the published APK to [target], reporting progress from 0 to 1. */
    suspend fun downloadBuild(target: File, onProgress: (Float) -> Unit): Unit = withContext(Dispatchers.IO) {
        val request = buildRequest("/apk") ?: throw ApiException(CANT_REACH)
        try {
            downloads.newCall(request).execute().use { resp ->
                if (resp.code != 200) throw ApiException(SOMETHING_WRONG)
                val total = resp.body.contentLength()
                resp.body.byteStream().use { input ->
                    target.outputStream().use { out ->
                        val buffer = ByteArray(64 * 1024)
                        var done = 0L
                        while (true) {
                            ensureActive()
                            val n = input.read(buffer)
                            if (n < 0) break
                            out.write(buffer, 0, n)
                            done += n
                            if (total > 0) onProgress((done.toFloat() / total).coerceIn(0f, 1f))
                        }
                    }
                }
            }
        } catch (_: IOException) {
            throw ApiException(CANT_REACH)
        }
    }

    /**
     * The server's change stream (`GET /api/events`). Stays open until the collector stops;
     * ends with an [IOException] when the connection fails or the server refuses.
     */
    fun events(): Flow<ServerEvent> = callbackFlow {
        val root = base ?: throw IOException("No server address.")
        val request = Request.Builder()
            .url(root.newBuilder().addPathSegments("api/events").build())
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
        val root = base ?: return null
        return Request.Builder()
            .url(root.newBuilder().addPathSegments("api/app/android$suffix").build())
            .header("Authorization", "Bearer $token")
            .build()
    }

    private suspend fun call(
        method: String,
        path: String,
        query: Map<String, String> = emptyMap(),
        body: String? = null,
    ): String = withContext(Dispatchers.IO) {
        val root = base ?: throw ApiException(CANT_REACH)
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
        val text: String
        val code: Int
        try {
            http.newCall(request).execute().use { resp ->
                code = resp.code
                text = resp.body.string()
            }
        } catch (_: IOException) {
            throw ApiException(CANT_REACH)
        } catch (_: IllegalArgumentException) {
            throw ApiException(CANT_REACH)
        }
        if (code in 200..299) return@withContext text
        val message = runCatching { json.decodeFromString<ErrorBody>(text).error?.message }.getOrNull()
        throw ApiException(message?.takeIf { it.isNotBlank() } ?: SOMETHING_WRONG)
    }
}

/** Any non-API failure (for example bad JSON) becomes the generic sentence. */
fun Throwable.toastMessage(): String = when (this) {
    is ApiException -> message ?: SOMETHING_WRONG
    is IOException -> CANT_REACH
    else -> SOMETHING_WRONG
}
