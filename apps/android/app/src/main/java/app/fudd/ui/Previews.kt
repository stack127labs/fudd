package app.fudd.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import app.fudd.data.Category
import app.fudd.data.CategoryTotal
import app.fudd.data.Payment
import app.fudd.data.Summary
import app.fudd.logic.Lists
import app.fudd.ui.categories.CategoriesContent
import app.fudd.ui.categories.CategorySheet
import app.fudd.ui.editor.AddTopRow
import app.fudd.ui.editor.EditorContent
import app.fudd.ui.history.HistoryContent
import app.fudd.ui.theme.FuddTheme
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

// Sample data from the mockups, for Android Studio previews only.
private val sampleCategories = listOf(
    Category("rent", "Rent", "🏠", "#8E6BC1", false, 0, 2),
    Category("groc", "Groceries", "🛒", "#6FA644", false, 1, 11),
    Category("food", "Food", "🍔", "#F0803C", false, 2, 17),
    Category("bill", "Bills", "🧾", "#D9A520", false, 3, 6),
    Category("shop", "Shopping", "🛍️", "#D9588C", false, 4, 6),
    Category("tran", "Transport", "🚌", "#4A86D9", false, 5, 13),
    Category("heal", "Health", "💊", "#2FA39A", false, 6, 3),
    Category("othr", "Other", "📦", "#9A8F8A", true, 7, 0),
)

private val sampleSummary = Summary(
    month = "2026-12", totalMinor = 4_238_000, paymentCount = 46, daysCounted = 24, averagePerDayMinor = 176_583,
    byCategory = listOf(
        CategoryTotal("rent", 1_800_000, 1, 0.4247),
        CategoryTotal("groc", 724_000, 9, 0.1708),
        CategoryTotal("food", 586_000, 14, 0.1383),
        CategoryTotal("bill", 412_000, 4, 0.0972),
        CategoryTotal("shop", 365_000, 5, 0.0861),
        CategoryTotal("tran", 231_000, 11, 0.0545),
        CategoryTotal("heal", 120_000, 2, 0.0283),
    ),
)

private val samplePayments = listOf(
    Payment("1", 48_000, "food", "Lunch", "2026-12-24T07:40:00.000Z"),
    Payment("2", 125_000, "groc", "Vegetables", "2026-12-24T05:12:00.000Z"),
    Payment("3", 6_000, "tran", "Metro", "2026-12-24T03:35:00.000Z"),
    Payment("4", 89_900, "shop", "Phone case", "2026-12-23T14:00:00.000Z"),
)

@Composable
private fun AddPreview(dark: Boolean) = FuddTheme(dark) {
    EditorContent(
        top = { AddTopRow("Spent in December", "₹42,380", {}, {}) },
        amount = "350",
        dateText = "Today, 1:42 pm",
        noteText = null,
        category = sampleCategories.first { it.id == "food" },
        onDate = {}, onNote = {}, onCategory = {}, onKey = {}, onBackspace = {}, onClear = {}, onSave = {},
    )
}

@Preview(widthDp = 360, heightDp = 640)
@Composable
private fun AddDarkPreview() = AddPreview(true)

@Preview(widthDp = 412, heightDp = 915)
@Composable
private fun AddLightPreview() = AddPreview(false)

@Preview(widthDp = 412, heightDp = 915)
@Composable
private fun HistoryPreview() = FuddTheme(true) {
    val zone = ZoneId.of("Asia/Kolkata")
    HistoryContent(
        title = "December 2026",
        month = YearMonth.of(2026, 12),
        summary = sampleSummary,
        shares = Lists.byCategory(sampleSummary, sampleCategories),
        categories = sampleCategories,
        groups = Lists.groupByDay(samplePayments, zone),
        filter = "",
        openRow = null,
        today = LocalDate.of(2026, 12, 24),
        zone = zone,
        onBack = {}, onPrev = {}, onNext = {}, onFilter = {}, onOpenRow = {}, onEdit = {}, onDelete = {},
    )
}

@Preview(widthDp = 412, heightDp = 915)
@Composable
private fun CategoriesPreview() = FuddTheme(false) {
    Box(Modifier.fillMaxSize()) {
        CategoriesContent(sampleCategories, sampleSummary, dark = false, onBack = {}, onTheme = {}, onSignOut = {}, onEdit = {}, onNew = {})
        CategorySheet(
            open = true, isNew = false, name = "Food", emoji = "🍔", color = "#F0803C",
            onName = {}, onEmoji = {}, onColor = {}, onDelete = {}, onSave = {}, onClose = {},
        )
    }
}
