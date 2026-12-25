package app.fudd

import android.app.Application
import app.fudd.data.ApiClient
import app.fudd.data.FuddStore
import app.fudd.data.ReleaseSource
import app.fudd.data.Session
import app.fudd.data.ThemePrefs
import app.fudd.data.Toasts
import app.fudd.data.Updater
import app.fudd.data.toastMessage
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus

class FuddApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Services.theme = ThemePrefs(this)
        // Safety net: anything that escapes becomes the toast instead of a crash.
        val guard = CoroutineExceptionHandler { _, e -> e.toastMessage()?.let(Toasts::show) }
        val session = Session(this)
        val api = ApiClient(session)
        val scope = MainScope() + guard
        Services.session = session
        Services.scope = scope
        Services.store = FuddStore(api, session, scope)
        session.onTokenChange = Services.store::clear
        Services.updater = Updater(this, api, ReleaseSource(BuildConfig.RELEASE_REPO), session, scope)
    }
}

/** Process-wide singletons, created in [FuddApp.onCreate]. */
object Services {
    lateinit var session: Session
    lateinit var store: FuddStore
    lateinit var theme: ThemePrefs
    lateinit var updater: Updater

    /** The app's own scope: work started here is not stopped by leaving a screen. */
    lateinit var scope: CoroutineScope

    /**
     * Signs out at once: the token is forgotten on the phone right away, and the server is told
     * (`POST /api/sign-out`) in the background. A failed call changes nothing on the phone.
     */
    fun signOut() {
        val s = session.current
        val token = s.token ?: return
        session.forget()
        scope.launch { store.api.signOut(s.address, token) }
    }
}
