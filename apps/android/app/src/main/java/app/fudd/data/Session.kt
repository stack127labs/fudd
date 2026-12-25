package app.fudd.data

import android.content.Context
import androidx.core.content.edit
import app.fudd.logic.Currency
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Which server this phone uses and its session token. [token] is null while signed out;
 * [address] stays, so the Connect screen opens with it filled in. [currency] is the install's
 * currency code, remembered so the first frame after a start is already right.
 */
data class SessionState(val address: String, val token: String?, val currency: String) {
    val signedIn: Boolean get() = token != null
}

/**
 * Kept in private app storage, in its own file. Backups and device transfer leave out every
 * shared-preferences file (res/xml/backup_rules.xml, data_extraction_rules.xml), so the token
 * never leaves the phone.
 */
class Session(context: Context) {
    private val prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    private val _state = MutableStateFlow(
        SessionState(
            address = prefs.getString(K_ADDRESS, null).orEmpty(),
            token = prefs.getString(K_TOKEN, null)?.takeIf { it.isNotEmpty() },
            currency = prefs.getString(K_CURRENCY, null) ?: Currency.INR.code,
        ),
    )
    val state: StateFlow<SessionState> = _state.asStateFlow()

    val current: SessionState get() = _state.value

    /**
     * Called, on whatever thread, every time the token changes: Sign out, a `401` from the
     * server, a new sign-in. The one place that drops what the old session had loaded.
     */
    @Volatile
    var onTokenChange: () -> Unit = {}

    fun signedIn(address: String, token: String, currency: String?) {
        val code = currency?.takeIf { it.isNotBlank() } ?: current.currency
        // Before the new state shows: what loads for the new session must not be dropped.
        onTokenChange()
        prefs.edit {
            putString(K_ADDRESS, address)
            putString(K_TOKEN, token)
            putString(K_CURRENCY, code)
        }
        _state.value = SessionState(address, token, code)
    }

    /**
     * Forgets the token, keeps the address. With [only], nothing happens unless that is still the
     * token in use, so a late answer to an old session cannot sign out a newer one.
     */
    fun forget(only: String? = null) {
        val now = current.token ?: return
        if (only != null && only != now) return
        prefs.edit { remove(K_TOKEN) }
        _state.update { it.copy(token = null) }
        onTokenChange()
    }

    fun setCurrency(code: String) {
        if (code.isBlank() || code == current.currency) return
        prefs.edit { putString(K_CURRENCY, code) }
        _state.update { it.copy(currency = code) }
    }

    private companion object {
        const val FILE = "fudd_session"
        const val K_ADDRESS = "address"
        const val K_TOKEN = "token"
        const val K_CURRENCY = "currency"
    }
}
