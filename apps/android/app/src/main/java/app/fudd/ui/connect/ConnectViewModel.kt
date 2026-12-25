package app.fudd.ui.connect

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.fudd.Services
import app.fudd.data.Session
import app.fudd.data.attempt
import kotlinx.coroutines.launch

/**
 * Connect: `GET /api/session` at the typed address, then `POST /api/sign-in`. Every failure is
 * a toast (attempt). On success the session holds the token and the app opens Add payment.
 */
class ConnectViewModel(private val session: Session = Services.session) : ViewModel() {

    /** The remembered address after a sign-out, or empty on a new install. */
    val rememberedAddress: String = session.current.address

    private var busy = false

    fun signIn(address: String, key: String) {
        if (busy) return
        busy = true
        viewModelScope.launch {
            val connected = attempt { Services.store.api.connect(address, key) }
            busy = false
            if (connected != null) session.signedIn(connected.address, connected.token, connected.currency)
        }
    }
}
