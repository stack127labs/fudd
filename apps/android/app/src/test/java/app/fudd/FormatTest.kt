package app.fudd

import app.fudd.logic.Currency
import app.fudd.logic.Format
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth

class FormatTest {
    private val INR = Currency.INR

    @Test
    fun indianGrouping() {
        assertEquals("0", Format.groupIndian("0"))
        assertEquals("999", Format.groupIndian("999"))
        assertEquals("1,000", Format.groupIndian("1000"))
        assertEquals("42,380", Format.groupIndian("42380"))
        assertEquals("1,00,000", Format.groupIndian("100000"))
        assertEquals("12,34,567", Format.groupIndian("1234567"))
        assertEquals("99,99,99,999", Format.groupIndian("999999999"))
    }

    @Test
    fun moneyShowsPaiseOnlyWhenNotZero() {
        assertEquals("₹42,380", Format.money(4_238_000, INR))
        assertEquals("₹1,00,000", Format.money(10_000_000, INR))
        assertEquals("₹0", Format.money(0, INR))
        assertEquals("₹4.2", Format.money(420, INR))
        assertEquals("₹59.75", Format.money(5975, INR))
        assertEquals("₹0.05", Format.money(5, INR))
        assertEquals("₹1,250.5", Format.money(125_050, INR))
        assertEquals("₹99,99,99,999.99", Format.money(99_999_999_999, INR))
    }

    @Test
    fun perDayAverageRoundsToWholeRupees() {
        assertEquals("₹1,766", Format.moneyWhole(176_583, INR))
        assertEquals("₹1,766", Format.moneyWhole(176_550, INR))
        assertEquals("₹1,765", Format.moneyWhole(176_549, INR))
        assertEquals("₹0", Format.moneyWhole(0, INR))
    }

    @Test
    fun shareHasOneDecimal() {
        assertEquals("42.5%", Format.share(0.4247))
        assertEquals("17.1%", Format.share(0.1708))
        assertEquals("2.8%", Format.share(0.0283))
        assertEquals("100.0%", Format.share(1.0))
        assertEquals("0.1%", Format.share(0.0005))
    }

    @Test
    fun counts() {
        assertEquals("1 payment", Format.paymentCount(1))
        assertEquals("46 payments", Format.paymentCount(46))
        assertEquals("0 payments", Format.paymentCount(0))
        assertEquals("1 payment this month", Format.categoryCount(1))
        assertEquals("0 payments this month", Format.categoryCount(0))
    }

    @Test
    fun monthStrings() {
        assertEquals("December 2026", Format.monthTitle(YearMonth.of(2026, 12)))
        assertEquals("Spent in December", Format.spentIn(YearMonth.of(2026, 12)))
        assertEquals("Spent in September", Format.spentIn(YearMonth.of(2026, 9)))
    }

    private val today = LocalDate.of(2026, 12, 24)

    @Test
    fun dayHeaders() {
        assertEquals("24 December · Today", Format.dayHeader(today, today))
        assertEquals("23 December", Format.dayHeader(LocalDate.of(2026, 12, 23), today))
        assertEquals("24 December 2025", Format.dayHeader(LocalDate.of(2025, 12, 24), today))
        assertEquals("1 January 2027", Format.dayHeader(LocalDate.of(2027, 1, 1), today))
    }

    @Test
    fun times() {
        assertEquals("1:10 pm", Format.time(LocalTime.of(13, 10)))
        assertEquals("9:05 am", Format.time(LocalTime.of(9, 5)))
        assertEquals("12:00 am", Format.time(LocalTime.of(0, 0)))
        assertEquals("12:30 pm", Format.time(LocalTime.of(12, 30)))
        assertEquals("11:59 pm", Format.time(LocalTime.of(23, 59)))
    }

    @Test
    fun dateChip() {
        assertEquals("Today, 1:42 pm", Format.dateChip(LocalDateTime.of(2026, 12, 24, 13, 42), today))
        assertEquals("23 Dec, 7:30 pm", Format.dateChip(LocalDateTime.of(2026, 12, 23, 19, 30), today))
        assertEquals("23 Dec 2025, 7:30 pm", Format.dateChip(LocalDateTime.of(2025, 12, 23, 19, 30), today))
        assertEquals("5 Sep, 8:00 am", Format.dateChip(LocalDateTime.of(2026, 9, 5, 8, 0), today))
    }
}
