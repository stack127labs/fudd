package app.fudd.ui.categories

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.fudd.Services
import app.fudd.data.Category
import app.fudd.data.FuddStore
import app.fudd.data.Toasts
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Category editor choices, in the order of docs/ui-rules.md. */
object CategoryChoices {
    val emojis = listOf("🍔", "🍕", "☕", "🛒", "🏠", "🚌", "⛽", "🧾", "🛍️", "💊", "🎬", "✈️", "🎁", "📦")
    val colors = listOf("#F0803C", "#6FA644", "#4A86D9", "#8E6BC1", "#D9A520", "#D9588C", "#2FA39A", "#9A8F8A")

    /** The 14 emoji cells; a current emoji not in the list takes the last cell. */
    fun emojiCells(current: String): List<String> =
        if (current.isEmpty() || current in emojis) emojis else emojis.dropLast(1) + current
}

class CategoriesViewModel(
    private val saved: SavedStateHandle,
    private val store: FuddStore = Services.store,
) : ViewModel() {

    val categories = store.categories
    val summary = store.homeSummary
    val dark = Services.theme.dark

    // Sheet state, kept across rotation and process death.
    val sheetOpen: StateFlow<Boolean> = saved.getStateFlow(K_OPEN, false)
    val editingId: StateFlow<String> = saved.getStateFlow(K_ID, "") // empty = new category
    val name: StateFlow<String> = saved.getStateFlow(K_NAME, "")
    val emoji: StateFlow<String> = saved.getStateFlow(K_EMOJI, CategoryChoices.emojis.first())
    val color: StateFlow<String> = saved.getStateFlow(K_COLOR, CategoryChoices.colors.first())

    private var busy = false

    /** Goes up each time a sheet opens, so a late answer cannot close a newer sheet. */
    private var sheet = 0

    fun refresh() = store.refresh()

    fun toggleTheme() = Services.theme.toggle()

    /** At once, with no confirmation. The app then opens Connect with the address filled in. */
    fun signOut() = Services.signOut()

    fun openNew() {
        sheet++
        saved[K_ID] = ""
        saved[K_NAME] = ""
        saved[K_EMOJI] = CategoryChoices.emojis.first()
        saved[K_COLOR] = CategoryChoices.colors.first()
        saved[K_OPEN] = true
    }

    fun openEdit(cat: Category) {
        sheet++
        saved[K_ID] = cat.id
        saved[K_NAME] = cat.name
        saved[K_EMOJI] = cat.emoji
        saved[K_COLOR] = cat.color.uppercase()
        saved[K_OPEN] = true
    }

    fun close() {
        saved[K_OPEN] = false
    }

    fun setName(v: String) {
        saved[K_NAME] = v.take(24)
    }

    fun setEmoji(v: String) {
        saved[K_EMOJI] = v
    }

    fun setColor(v: String) {
        saved[K_COLOR] = v
    }

    fun save() {
        if (busy) return
        val n = name.value.trim()
        if (n.isEmpty()) {
            Toasts.show("Enter a name.")
            return
        }
        val id = editingId.value
        val e = emoji.value
        val c = color.value
        val sentFrom = sheet
        busy = true
        viewModelScope.launch {
            val ok = store.write {
                if (id.isEmpty()) store.api.createCategory(n, e, c) else store.api.updateCategory(id, n, e, c)
            }
            busy = false
            if (ok != null && sentFrom == sheet) close()
        }
    }

    fun delete() {
        val id = editingId.value
        if (busy || id.isEmpty()) return
        val sentFrom = sheet
        busy = true
        viewModelScope.launch {
            val ok = store.write { store.api.deleteCategory(id) }
            busy = false
            if (ok != null && sentFrom == sheet) close()
        }
    }

    private companion object {
        const val K_OPEN = "c_open"
        const val K_ID = "c_id"
        const val K_NAME = "c_name"
        const val K_EMOJI = "c_emoji"
        const val K_COLOR = "c_color"
    }
}
