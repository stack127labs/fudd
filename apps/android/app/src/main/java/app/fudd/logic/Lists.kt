package app.fudd.logic

import app.fudd.data.Category
import app.fudd.data.Payment
import app.fudd.data.Summary
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

data class DayGroup(val date: LocalDate, val payments: List<Payment>, val totalMinor: Long)

data class CategoryShare(
    val category: Category,
    val totalMinor: Long,
    val paymentCount: Int,
    val share: Double,
    /** Total divided by the largest category total, 0..1. */
    val barFraction: Float,
)

object Lists {

    /** Editor chips: recentCount high first, ties by position; [frontId] (the edited payment's category) first. */
    fun editorChips(categories: List<Category>, frontId: String? = null): List<Category> {
        val sorted = categories.sortedWith(
            compareByDescending<Category> { it.recentCount }.thenBy { it.position },
        )
        if (frontId == null) return sorted
        val front = sorted.firstOrNull { it.id == frontId } ?: return sorted
        return listOf(front) + sorted.filter { it.id != frontId }
    }

    /**
     * Widths for pills that share [room]. Each gets what it wants when they all fit. When they
     * do not, the wide ones are cut to an equal share and the narrow ones keep their width.
     */
    fun shareWidth(wants: List<Int>, room: Int): List<Int> {
        val out = IntArray(wants.size)
        var left = room.coerceAtLeast(0)
        val order = wants.indices.sortedBy { wants[it] }
        order.forEachIndexed { n, i ->
            val w = minOf(wants[i], left / (order.size - n))
            out[i] = w
            left -= w
        }
        return out.toList()
    }

    /** "By category" rows, in summary.byCategory order. Unknown category ids are skipped. */
    fun byCategory(summary: Summary?, categories: List<Category>): List<CategoryShare> {
        if (summary == null) return emptyList()
        val byId = categories.associateBy { it.id }
        val max = summary.byCategory.maxOfOrNull { it.totalMinor } ?: 0L
        return summary.byCategory.mapNotNull { t ->
            val cat = byId[t.categoryId] ?: return@mapNotNull null
            CategoryShare(
                category = cat,
                totalMinor = t.totalMinor,
                paymentCount = t.paymentCount,
                share = t.share,
                barFraction = barFraction(t.totalMinor, max),
            )
        }
    }

    fun barFraction(total: Long, max: Long): Float =
        if (max <= 0) 0f else (total.toDouble() / max.toDouble()).toFloat().coerceIn(0f, 1f)

    /** Categories screen: payments this month per category, 0 when absent. */
    fun monthCount(summary: Summary?, categoryId: String): Int =
        summary?.byCategory?.firstOrNull { it.categoryId == categoryId }?.paymentCount ?: 0

    /**
     * Payments grouped by local day: newest day first, newest payment first inside a day.
     * [categoryId] keeps only that category; day totals are sums of the rows kept.
     */
    fun groupByDay(payments: List<Payment>, zone: ZoneId, categoryId: String? = null): List<DayGroup> {
        val shown = payments
            .filter { categoryId == null || it.categoryId == categoryId }
            .sortedWith(
                compareByDescending<Payment> { Instant.parse(it.paidAt) }
                    .thenByDescending { it.createdAt },
            )
        val groups = LinkedHashMap<LocalDate, MutableList<Payment>>()
        for (p in shown) {
            val day = Instant.parse(p.paidAt).atZone(zone).toLocalDate()
            groups.getOrPut(day) { mutableListOf() }.add(p)
        }
        return groups.map { (date, list) -> DayGroup(date, list, list.sumOf { it.amountMinor }) }
    }
}
