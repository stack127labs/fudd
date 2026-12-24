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
import androidx.core.net.toUri
import app.fudd.BuildConfig
import app.fudd.Services
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

sealed interface UpdateState {
    /** Up to date, or not known yet. */
    data object None : UpdateState

    /** The server has a newer build. */
    data class Ready(val build: AppBuild) : UpdateState

    /** Downloading ([progress] 0 to 1), then handing over to Android to install. */
    data class Working(val progress: Float) : UpdateState
}

/**
 * Updates the app from the server's published build (docs/api.md, "Android build").
 * The download is checked against the published size and SHA-256 before Android gets it,
 * and Android itself only accepts a build signed with the same key as the installed app.
 */
class Updater(
    private val app: Application,
    private val api: ApiClient,
    private val scope: CoroutineScope,
    private val installed: Int = BuildConfig.VERSION_CODE,
) {
    private val _state = MutableStateFlow<UpdateState>(UpdateState.None)
    val state: StateFlow<UpdateState> = _state.asStateFlow()

    private var checking = false

    /** Quietly asks the server for a newer build. A failed check shows nothing. */
    fun check() {
        if (checking || _state.value is UpdateState.Working) return
        checking = true
        scope.launch {
            val build = api.latestBuild()
            checking = false
            if (_state.value is UpdateState.Working) return@launch
            _state.value = if (build != null && build.versionCode > installed) UpdateState.Ready(build) else UpdateState.None
        }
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
        _state.value = UpdateState.Working(0f)
        scope.launch {
            val handedOver = attempt {
                val file = File(app.cacheDir, "update.apk")
                api.downloadBuild(file) { _state.value = UpdateState.Working(it) }
                withContext(Dispatchers.IO) {
                    if (file.length() != ready.build.sizeBytes || sha256(file) != ready.build.sha256) {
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
