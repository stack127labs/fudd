package app.fudd.data

import android.content.Context
import androidx.core.content.edit
import java.time.YearMonth
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** One short sentence at the top of the screen. A new one replaces the old one. */
data class ToastMessage(val text: String, val id: Long)

object Toasts {
    private var next = 0L
    private val _current = MutableStateFlow<ToastMessage?>(null)
    val current: StateFlow<ToastMessage?> = _current.asStateFlow()

    fun show(text: String) {
        _current.value = ToastMessage(text, ++next)
    }

    fun dismiss(id: Long) {
        if (_current.value?.id == id) _current.value = null
    }
}

/** The short "done" buzz. Asked for after every change the server accepted. */
object Haptics {
    private val _done = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val done: SharedFlow<Unit> = _done.asSharedFlow()

    fun done() {
        _done.tryEmit(Unit)
    }
}

/**
 * Runs [block]; on failure shows the toast and returns null. Cancellation passes through.
 * [block] runs in its own scope, so a failed `async` inside it lands here instead of
 * crashing the caller's scope.
 */
suspend fun <T> attempt(block: suspend CoroutineScope.() -> T): T? = try {
    coroutineScope { block() }
} catch (e: CancellationException) {
    throw e
} catch (e: Throwable) {
    Toasts.show(e.toastMessage())
    null
}

fun deviceZone(): ZoneId = ZoneId.systemDefault()
fun deviceTz(): String = deviceZone().id
fun currentMonth(): YearMonth = YearMonth.now(deviceZone())

/**
 * App-wide data shared by the screens: the categories and the current month's summary
 * (home pill and category counts). [version] goes up after every change so open screens reload,
 * whether the change was made here or in another app ([follow]).
 */
class FuddStore(val api: ApiClient, private val scope: CoroutineScope) {
    private val _categories = MutableStateFlow<List<Category>?>(null)
    val categories: StateFlow<List<Category>?> = _categories.asStateFlow()

    private val _homeSummary = MutableStateFlow<Summary?>(null)
    val homeSummary: StateFlow<Summary?> = _homeSummary.asStateFlow()

    private val _version = MutableStateFlow(0)
    val version: StateFlow<Int> = _version.asStateFlow()

    private var refreshRun = 0

    /**
     * Reload categories and this month's summary. One toast at most for the pair.
     * Only the newest refresh publishes, so a slow old answer cannot replace newer data.
     */
    fun refresh() {
        val run = ++refreshRun
        scope.launch {
            attempt {
                val month = currentMonth()
                val cats = async { api.categories() }
                val sum = async { api.summary(month, deviceTz()) }
                val newCats = cats.await()
                val newSum = sum.await()
                if (run == refreshRun) {
                    _categories.value = newCats
                    _homeSummary.value = newSum
                }
            }
        }
    }

    /**
     * Runs a change in the app's own scope, so leaving the screen cannot stop it half-way:
     * the request finishes and the shared data reloads even if the caller is gone.
     * On failure shows the toast and returns null.
     */
    suspend fun <T : Any> write(block: suspend () -> T): T? =
        scope.async { attempt { block() }?.also { changed() } }.await()

    /** Called after every successful [write]. */
    private fun changed() {
        Haptics.done()
        reload()
    }

    /** Reloads the shared data and tells the open screens to reload theirs. */
    private fun reload() {
        _version.value++
        refresh()
    }

    /**
     * Live updates. Follows the server's change stream until cancelled, so run it only while
     * the app is on screen. A change made in any app reloads what this one shows, and so does
     * every new connection, because changes made before it was open were missed.
     * A stream that fails is retried quietly: no toast, the next connection reloads everything.
     */
    suspend fun follow() {
        var wait = RETRY_FIRST_MS
        while (true) {
            try {
                api.events().collect {
                    wait = RETRY_FIRST_MS
                    reload()
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Retried below.
            }
            delay(wait)
            wait = (wait * 2).coerceAtMost(RETRY_MAX_MS)
        }
    }

    private companion object {
        const val RETRY_FIRST_MS = 1_000L
        const val RETRY_MAX_MS = 30_000L
    }
}

/** Theme choice, remembered on the device. Dark is the default. */
class ThemePrefs(context: Context) {
    private val prefs = context.getSharedPreferences("fudd", Context.MODE_PRIVATE)
    private val _dark = MutableStateFlow(prefs.getBoolean(KEY, true))
    val dark: StateFlow<Boolean> = _dark.asStateFlow()

    fun toggle() {
        val next = !_dark.value
        prefs.edit { putBoolean(KEY, next) }
        _dark.value = next
    }

    private companion object {
        const val KEY = "dark"
    }
}
