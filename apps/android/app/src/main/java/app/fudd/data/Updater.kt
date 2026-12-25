package app.fudd.data

import android.annotation.SuppressLint
import android.app.Application
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.provider.Settings
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import app.fudd.BuildConfig
import app.fudd.Services
import app.fudd.logic.BuildPlace
import app.fudd.logic.UpdateChoice
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

sealed interface UpdateState {
    /** Up to date, or not known yet. */
    data object None : UpdateState

    /** A newer build is published at [place]. */
    data class Ready(val build: AppBuild, val place: BuildPlace) : UpdateState

    /** Downloading ([progress] 0 to 1), then handing over to Android to install. */
    data class Working(val progress: Float) : UpdateState
}

/** What one look at GitHub found. [answered] is false when GitHub could not be reached at all. */
data class ReleaseLook(val answered: Boolean, val build: AppBuild?)

/**
 * The official builds on GitHub Releases: `https://github.com/<repo>/releases/latest/download/`.
 * Its own HTTP client with no token, no cookies and no server address: nothing of the person's
 * fudd ever goes to GitHub. GitHub answers with redirects to its file host; they are followed.
 */
class ReleaseSource(repo: String) : BuildSource {
    private val base = "https://github.com/$repo/releases/latest/download/".toHttpUrlOrNull()

    private val http = OkHttpClient.Builder()
        .followRedirects(true)
        .followSslRedirects(true)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .callTimeout(20, TimeUnit.SECONDS)
        .build()

    private val downloads = http.newBuilder()
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(10, TimeUnit.MINUTES)
        .build()

    private val json = Json { ignoreUnknownKeys = true }

    /** `android.json` of the latest release. A 404 (no release, or no such file) is an answer with no build. */
    suspend fun look(): ReleaseLook = withContext(Dispatchers.IO) {
        val url = base?.resolve(META) ?: return@withContext ReleaseLook(answered = false, build = null)
        try {
            http.newCall(Request.Builder().url(url).build()).execute().use { resp ->
                val build = if (resp.code == 200) {
                    runCatching { json.decodeFromString<AppBuild>(resp.body.string()) }.getOrNull()
                } else {
                    null
                }
                ReleaseLook(answered = true, build = build)
            }
        } catch (_: IOException) {
            ReleaseLook(answered = false, build = null)
        }
    }

    override suspend fun latestBuild(): AppBuild? = look().build

    override suspend fun downloadBuild(target: File, sizeBytes: Long, onProgress: (Float) -> Unit) {
        val url = base?.resolve(APK) ?: throw ApiException(CANT_REACH)
        download(downloads, Request.Builder().url(url).build(), target, sizeBytes, onProgress)
    }

    private companion object {
        const val META = "android.json"
        const val APK = "fudd.apk"
    }
}

/**
 * Updates the app from the official releases on GitHub or from the person's own server
 * (docs/ui-rules.md, "App updates (Android)"), whichever has the higher build.
 * The download is checked against the published size and SHA-256 before Android gets it,
 * and Android itself only accepts a build signed with the same key as the installed app.
 */
class Updater(
    private val app: Application,
    private val server: ApiClient,
    private val releases: ReleaseSource,
    private val session: Session,
    private val scope: CoroutineScope,
    private val installed: Int = BuildConfig.VERSION_CODE,
) {
    private val _state = MutableStateFlow<UpdateState>(UpdateState.None)
    val state: StateFlow<UpdateState> = _state.asStateFlow()

    /** The last look at GitHub and what it found, so a look every 6 hours is enough. */
    private val prefs = app.getSharedPreferences("fudd_updates", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    private var checkJob: Job? = null

    /**
     * Quietly looks for a newer build: the own server on every call (while signed in), GitHub at
     * most once every 6 hours. A place that does not answer is skipped; nothing is shown.
     */
    fun check() {
        if (_state.value is UpdateState.Working) return
        checkJob?.cancel()
        checkJob = scope.launch {
            val own = async { if (session.current.signedIn) server.latestBuild() else null }
            val official = async { releasesBuild() }
            val offer = UpdateChoice.choose(installed, official.await(), own.await())
            if (_state.value is UpdateState.Working) return@launch
            _state.value = offer?.let { UpdateState.Ready(it.build, it.place) } ?: UpdateState.None
        }
    }

    /** GitHub's build: a fresh look when one is due, otherwise what the last look found. */
    private suspend fun releasesBuild(): AppBuild? {
        val now = System.currentTimeMillis()
        if (UpdateChoice.releasesDue(prefs.getLong(K_LAST_LOOK, 0L), now)) {
            // Written before asking: a GitHub that does not answer is not asked again at once either.
            prefs.edit { putLong(K_LAST_LOOK, now) }
            val look = releases.look()
            if (look.answered) {
                prefs.edit {
                    if (look.build != null) putString(K_BUILD, json.encodeToString(look.build)) else remove(K_BUILD)
                }
                return look.build
            }
        }
        val saved = prefs.getString(K_BUILD, null) ?: return null
        return runCatching { json.decodeFromString<AppBuild>(saved) }.getOrNull()
    }

    /** Download the newer build and install it. */
    fun start() {
        val ready = _state.value as? UpdateState.Ready ?: return
        if (!app.packageManager.canRequestPackageInstalls()) {
            // Android's own switch that lets this app install apps. Asked once.
            val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${app.packageName}".toUri())
            runCatching { app.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            return
        }
        checkJob?.cancel()
        _state.value = UpdateState.Working(0f)
        val source: BuildSource = if (ready.place == BuildPlace.Releases) releases else server
        scope.launch {
            val handedOver = attempt {
                val file = File(app.cacheDir, "update.apk")
                source.downloadBuild(file, ready.build.sizeBytes) { _state.value = UpdateState.Working(it) }
                withContext(Dispatchers.IO) {
                    if (file.length() != ready.build.sizeBytes || sha256(file) != ready.build.sha256.lowercase()) {
                        file.delete()
                        throw ApiException(SOMETHING_WRONG)
                    }
                    install(file)
                }
            }
            // On success Android takes over and replaces the app; InstallReceiver hears about anything else.
            if (handedOver == null) _state.value = ready
        }
    }

    /** From [InstallReceiver]: Android did not install the build. */
    fun installEnded(failed: Boolean) {
        if (failed) Toasts.show(SOMETHING_WRONG)
        _state.value = UpdateState.None
        check()
    }

    private companion object {
        const val K_LAST_LOOK = "releases_last_look"
        const val K_BUILD = "releases_build"
    }

    private fun install(file: File) {
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(app.packageName)
            setSize(file.length())
            // An app updating itself may skip Android's confirm screen (Android 12 and newer).
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("fudd.apk", 0, file.length()).use { out ->
                file.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            val result = PendingIntent.getBroadcast(
                app,
                id,
                Intent(app, InstallReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or mutable,
            )
            session.commit(result.intentSender)
        }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                digest.update(buffer, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}

/** Android reports the progress of an install here. Not exported: only Android can reach it. */
class InstallReceiver : BroadcastReceiver() {
    @SuppressLint("UnsafeIntentLaunch")
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            // Android wants the user to confirm: show its own screen.
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                val shown = confirm != null && runCatching {
                    context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.isSuccess
                if (!shown) Services.updater.installEnded(failed = true)
            }
            PackageInstaller.STATUS_SUCCESS -> Unit
            PackageInstaller.STATUS_FAILURE_ABORTED -> Services.updater.installEnded(failed = false)
            else -> Services.updater.installEnded(failed = true)
        }
    }
}
