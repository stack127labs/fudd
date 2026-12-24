package app.fudd.ui.history

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.fudd.Services
import app.fudd.data.FuddStore
import app.fudd.data.Payment
import app.fudd.data.Summary
import app.fudd.data.attempt
import app.fudd.data.currentMonth
import app.fudd.data.deviceTz
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import java.time.YearMonth

class HistoryViewModel(
    private val saved: SavedStateHandle,
    private val store: FuddStore = Services.store,
) : ViewModel() {

    val month: StateFlow<String> = saved.getStateFlow(K_MONTH, currentMonth().toString())

    /** Category id of the filter chip; empty is "All". */
    val filter: StateFlow<String> = saved.getStateFlow(K_FILTER, "")

    private val _summary = MutableStateFlow<Summary?>(null)
    val summary = _summary.asStateFlow()

    private val _payments = MutableStateFlow<List<Payment>?>(null)
    val payments = _payments.asStateFlow()

    /** The row whose edit/delete actions are revealed. */
    private val _openRow = MutableStateFlow<String?>(null)
    val openRow = _openRow.asStateFlow()

    val categories = store.categories

    private var loadJob: Job? = null

    init {
        viewModelScope.launch { store.version.drop(1).collect { reload() } }
    }

    fun reload() {
        val m = YearMonth.parse(month.value)
        loadJob?.cancel()
        loadJob = viewModelScope.launch {
            attempt {
                val s = async { store.api.summary(m, deviceTz()) }
                val p = async { store.api.payments(m, deviceTz()) }
                val sum = s.await()
                val list = p.await()
                if (month.value == m.toString()) {
                    _summary.value = sum
                    _payments.value = list
                    // The filter chips come from the summary; a filter with no chip goes back to "All".
                    val f = filter.value
                    if (f.isNotEmpty() && sum.byCategory.none { it.categoryId == f }) saved[K_FILTER] = ""
                }
            }
        }
        if (store.categories.value == null) store.refresh()
    }

    fun shiftMonth(by: Long) {
        saved[K_MONTH] = YearMonth.parse(month.value).plusMonths(by).toString()
        saved[K_FILTER] = ""
        _openRow.value = null
        _summary.value = null
        _payments.value = null
        reload()
    }

    fun setFilter(categoryId: String) {
        saved[K_FILTER] = categoryId
        _openRow.value = null
    }

    fun setOpenRow(id: String?) {
        _openRow.value = id
    }

    private val deleting = mutableSetOf<String>()

    fun delete(p: Payment) {
        _openRow.value = null
        if (!deleting.add(p.id)) return
        viewModelScope.launch {
            if (store.write { store.api.deletePayment(p.id) } != null) {
                _payments.value = _payments.value?.filter { it.id != p.id }
            } else {
                deleting.remove(p.id)
            }
        }
    }

    private companion object {
        const val K_MONTH = "h_month"
        const val K_FILTER = "h_filter"
    }
}
