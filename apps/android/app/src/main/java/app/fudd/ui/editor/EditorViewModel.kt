package app.fudd.ui.editor

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import app.fudd.Services
import app.fudd.data.FuddStore
import app.fudd.data.Toasts
import app.fudd.data.deviceZone
import app.fudd.logic.AmountEntry
import app.fudd.logic.Lists
import app.fudd.ui.nav.EditRoute
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.format.DateTimeFormatter

/**
 * Add payment (no route args) or Edit payment ([EditRoute] args).
 * Everything typed lives in [SavedStateHandle], so rotation and process death keep it.
 */
class EditorViewModel(
    private val saved: SavedStateHandle,
    private val store: FuddStore = Services.store,
) : ViewModel() {

    val edit: EditRoute? = if (saved.contains("id")) saved.toRoute<EditRoute>() else null
    val isEdit get() = edit != null

    init {
        val e = edit
        if (e != null && saved.get<Boolean>(K_INIT) != true) {
            saved[K_AMOUNT] = AmountEntry.fromMinor(e.amountMinor)
            saved[K_NOTE] = e.note
            saved[K_PAID_AT] = runCatching { Instant.parse(e.paidAt).toEpochMilli() }.getOrDefault(NOW)
            saved[K_CATEGORY] = e.categoryId
            saved[K_INIT] = true
        }
    }

    val amount: StateFlow<String> = saved.getStateFlow(K_AMOUNT, "")
    val note: StateFlow<String> = saved.getStateFlow(K_NOTE, "")

    /** Epoch millis of the chosen date and time, or [NOW] for "now". */
    val paidAt: StateFlow<Long> = saved.getStateFlow(K_PAID_AT, NOW)

    /** Selected category id; empty means "the first chip". */
    val selected: StateFlow<String> = saved.getStateFlow(K_CATEGORY, "")

    val chips = store.categories
        .map { Lists.editorChips(it.orEmpty(), edit?.categoryId) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, Lists.editorChips(store.categories.value.orEmpty(), edit?.categoryId))

    val homeSummary = store.homeSummary

    private val _close = Channel<Unit>(Channel.CONFLATED)
    val close = _close.receiveAsFlow()

    private var busy = false

    // While a save or delete is on its way, input is ignored: the answer applies to what was sent.
    fun press(key: Char) {
        if (busy) return
        saved[K_AMOUNT] = AmountEntry.press(amount.value, key)
    }

    fun backspace() {
        if (busy) return
        saved[K_AMOUNT] = AmountEntry.backspace(amount.value)
    }

    fun clearAmount() {
        if (busy) return
        saved[K_AMOUNT] = ""
    }

    fun setNote(text: String) {
        if (busy) return
        saved[K_NOTE] = text.take(140)
    }

    fun setPaidAt(millis: Long) {
        if (busy) return
        saved[K_PAID_AT] = millis
    }

    fun select(id: String) {
        if (busy) return
        saved[K_CATEGORY] = id
    }

    fun refresh() = store.refresh()

    fun save() {
        if (busy) return
        val minor = AmountEntry.toMinor(amount.value)
        if (minor <= 0) {
            Toasts.show("Enter an amount.")
            return
        }
        val categoryId = selectedId(chips.value.map { it.id }, selected.value).orEmpty()
        val noteText = note.value.trim()
        val chosen = paidAt.value
        busy = true
        viewModelScope.launch {
            val e = edit
            val ok = if (e == null) {
                store.write { store.api.createPayment(minor, categoryId, noteText, chosen.takeIf { it != NOW }?.let(::iso)) }
            } else {
                val at = if (chosen == NOW) iso(System.currentTimeMillis()) else iso(chosen)
                store.write { store.api.updatePayment(e.id, minor, categoryId, noteText, at) }
            }
            busy = false
            if (ok == null) return@launch
            if (e == null) {
                saved[K_AMOUNT] = ""
                saved[K_NOTE] = ""
                saved[K_PAID_AT] = NOW
                saved[K_CATEGORY] = ""
            } else {
                _close.trySend(Unit)
            }
        }
    }

    fun delete() {
        val e = edit ?: return
        if (busy) return
        busy = true
        viewModelScope.launch {
            val ok = store.write { store.api.deletePayment(e.id) }
            busy = false
            if (ok != null) _close.trySend(Unit)
        }
    }

    private fun iso(millis: Long): String =
        DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(Instant.ofEpochMilli(millis).atZone(deviceZone()).toOffsetDateTime())

    companion object {
        const val NOW = -1L

        /** The chosen id while it is still a chip (or chips are not loaded yet), else the first chip. */
        fun selectedId(chipIds: List<String>, chosen: String): String? = when {
            chosen.isNotEmpty() && (chipIds.isEmpty() || chosen in chipIds) -> chosen
            else -> chipIds.firstOrNull()
        }

        private const val K_AMOUNT = "e_amount"
        private const val K_NOTE = "e_note"
        private const val K_PAID_AT = "e_paidAt"
        private const val K_CATEGORY = "e_category"
        private const val K_INIT = "e_init"
    }
}
