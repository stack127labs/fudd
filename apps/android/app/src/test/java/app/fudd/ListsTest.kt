package app.fudd

import app.fudd.data.Category
import app.fudd.data.CategoryTotal
import app.fudd.data.Payment
import app.fudd.data.Summary
import app.fudd.logic.Lists
import app.fudd.ui.categories.CategoryChoices
import app.fudd.ui.editor.EditorViewModel
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class ListsTest {

    private fun cat(id: String, position: Int, recent: Int, default: Boolean = false) =
        Category(id, id, "x", "#9A8F8A", default, position, recent)

    private val cats = listOf(
        cat("rent", 0, 2), cat("groc", 1, 11), cat("food", 2, 17), cat("bill", 3, 6),
        cat("shop", 4, 6), cat("tran", 5, 13), cat("heal", 6, 3), cat("othr", 7, 0, true),
    )

    @Test
    fun chipsByRecentCountThenPosition() {
        assertEquals(
            listOf("food", "tran", "groc", "bill", "shop", "heal", "rent", "othr"),
            Lists.editorChips(cats).map { it.id },
        )
    }

    @Test
    fun editedCategoryGoesFirst() {
        assertEquals(
            listOf("shop", "food", "tran", "groc", "bill", "heal", "rent", "othr"),
            Lists.editorChips(cats, "shop").map { it.id },
        )
        // unknown id leaves the order alone
        assertEquals(Lists.editorChips(cats), Lists.editorChips(cats, "gone"))
    }

    @Test
    fun pillsShareTheRoom() {
        // all fit: nothing is cut
        assertEquals(listOf(70, 30), Lists.shareWidth(listOf(70, 30), 180))
        // a wide one gives way, the narrow one keeps its width
        assertEquals(listOf(150, 30), Lists.shareWidth(listOf(170, 30), 180))
        // two wide ones get the same
        assertEquals(listOf(90, 90), Lists.shareWidth(listOf(170, 130), 180))
        assertEquals(listOf(0, 0), Lists.shareWidth(listOf(40, 40), -5))
        assertEquals(emptyList<Int>(), Lists.shareWidth(emptyList(), 100))
    }

    @Test
    fun selectedChipFallsBackToFirst() {
        val ids = listOf("food", "tran")
        assertEquals("food", EditorViewModel.selectedId(ids, ""))
        assertEquals("tran", EditorViewModel.selectedId(ids, "tran"))
        assertEquals("food", EditorViewModel.selectedId(ids, "deleted"))
        assertEquals("shop", EditorViewModel.selectedId(emptyList(), "shop"))
        assertEquals(null, EditorViewModel.selectedId(emptyList(), ""))
    }

    @Test
    fun byCategoryKeepsSummaryOrderAndBars() {
        val summary = Summary(
            month = "2026-12", totalMinor = 3_000_000, paymentCount = 3, averagePerDayMinor = 0,
            byCategory = listOf(
                CategoryTotal("rent", 1_800_000, 1, 0.6),
                CategoryTotal("groc", 900_000, 1, 0.3),
                CategoryTotal("food", 300_000, 1, 0.1),
            ),
        )
        val rows = Lists.byCategory(summary, cats)
        assertEquals(listOf("rent", "groc", "food"), rows.map { it.category.id })
        assertEquals(listOf(1f, 0.5f, 1f / 6f), rows.map { it.barFraction })
        assertEquals(1, Lists.monthCount(summary, "rent"))
        assertEquals(0, Lists.monthCount(summary, "othr"))
        assertEquals(0, Lists.monthCount(null, "rent"))
    }

    private fun pay(id: String, minor: Long, cat: String, at: String, created: String = at) =
        Payment(id, minor, cat, "", at, created, created)

    @Test
    fun groupsByLocalDayNewestFirstWithTotals() {
        val zone = ZoneId.of("Asia/Kolkata")
        val list = listOf(
            pay("a", 6000, "tran", "2026-12-24T03:35:00.000Z"), // 9:05 am on 24th
            pay("b", 48000, "food", "2026-12-24T07:40:00.000Z"), // 1:10 pm on 24th
            pay("c", 14000, "tran", "2026-12-23T03:50:00.000Z"),
            pay("d", 125000, "groc", "2026-12-24T05:12:00.000Z"),
            // 11:00 pm UTC on the 23rd is 4:30 am on the 24th in India
            pay("e", 100, "food", "2026-12-23T23:00:00.000Z"),
        )
        val groups = Lists.groupByDay(list, zone)
        assertEquals(listOf(LocalDate.of(2026, 12, 24), LocalDate.of(2026, 12, 23)), groups.map { it.date })
        assertEquals(listOf("b", "d", "a", "e"), groups[0].payments.map { it.id })
        assertEquals(179_100, groups[0].totalMinor)
        assertEquals(14_000, groups[1].totalMinor)

        val onlyTransport = Lists.groupByDay(list, zone, "tran")
        assertEquals(listOf(6000L, 14000L), onlyTransport.map { it.totalMinor })
        assertEquals(listOf("a"), onlyTransport[0].payments.map { it.id })
    }

    @Test
    fun sameTimeNewestCreatedFirst() {
        val zone = ZoneId.of("Asia/Kolkata")
        val list = listOf(
            pay("old", 1, "x", "2026-12-24T07:40:00.000Z", "2026-12-24T07:40:01.000Z"),
            pay("new", 2, "x", "2026-12-24T07:40:00.000Z", "2026-12-24T07:40:09.000Z"),
        )
        assertEquals(listOf("new", "old"), Lists.groupByDay(list, zone)[0].payments.map { it.id })
    }

    @Test
    fun emojiCells() {
        assertEquals(14, CategoryChoices.emojiCells("🍔").size)
        assertEquals(CategoryChoices.emojis, CategoryChoices.emojiCells("🍔"))
        val custom = CategoryChoices.emojiCells("🐶")
        assertEquals("🐶", custom.last())
        assertEquals(CategoryChoices.emojis.dropLast(1), custom.dropLast(1))
    }
}
