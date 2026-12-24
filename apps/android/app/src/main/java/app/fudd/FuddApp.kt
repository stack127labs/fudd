package app.fudd

import android.app.Application
import app.fudd.data.ApiClient
import app.fudd.data.FuddStore
import app.fudd.data.ThemePrefs
import app.fudd.data.Toasts
import app.fudd.data.Updater
import app.fudd.data.toastMessage
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.plus

class FuddApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Services.theme = ThemePrefs(this)
        // Safety net: anything that escapes becomes the toast instead of a crash.
        val guard = CoroutineExceptionHandler { _, e -> Toasts.show(e.toastMessage()) }
        val api = ApiClient(BuildConfig.API_BASE_URL, BuildConfig.API_TOKEN)
        val scope = MainScope() + guard
        Services.store = FuddStore(api, scope)
        Services.updater = Updater(this, api, scope)
    }
}

/** Process-wide singletons, created in [FuddApp.onCreate]. */
object Services {
    lateinit var store: FuddStore
    lateinit var theme: ThemePrefs
    lateinit var updater: Updater
}
