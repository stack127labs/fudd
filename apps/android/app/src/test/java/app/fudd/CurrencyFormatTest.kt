package app.fudd

import app.fudd.logic.AmountEntry
import app.fudd.logic.Currency
import app.fudd.logic.Format
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CurrencyFormatTest {
    private fun money(minor: Long, code: String) = Format.money(minor, Currency.of(code))

    @Test
    fun symbolsFromTheTable() {
        assertEquals("₹42,380", money(4_238_000, "INR"))
        assertEquals("$42,380", money(4_238_000, "USD"))
        assertEquals("€42,380", money(4_238_000, "EUR"))
        assertEquals("£42,380", money(4_238_000, "GBP"))
        assertEquals("¥42,380", money(4_238_000, "JPY"))
        assertEquals("A$42,380", money(4_238_000, "AUD"))
        assertEquals("NZ$42,380", money(4_238_000, "NZD"))
        assertEquals("E£42,380", money(4_238_000, "EGP"))
        assertEquals("₪42,380", money(4_238_000, "ILS"))
        assertEquals("৳42,380", money(4_238_000, "BDT"))
    }

    @Test
    fun aSymbolEndingInALetterGetsASpace() {
        assertEquals("CHF 42,380", money(4_238_000, "CHF"))
        assertEquals("kr 42,380", money(4_238_000, "SEK"))
        assertEquals("kr 42,380", money(4_238_000, "NOK"))
        assertEquals("zł 42,380", money(4_238_000, "PLN"))
        assertEquals("AED 42,380", money(4_238_000, "AED"))
        assertEquals("R 42,380", money(4_238_000, "ZAR"))
        assertEquals("KSh 42,380", money(4_238_000, "KES"))
        assertEquals("Rp 42,380", money(4_238_000, "IDR"))
        assertEquals("RM 42,380", money(4_238_000, "MYR"))
        assertEquals("Rs 42,380", money(4_238_000, "LKR"))
        assertEquals("CHF ", Currency.of("CHF").prefix)
        assertEquals("$", Currency.of("USD").prefix)
        assertEquals("R$", Currency.of("BRL").prefix)
    }

    @Test
    fun indianGroupingOnlyForFourCurrencies() {
        assertEquals("₹1,00,000", money(10_000_000, "INR"))
        assertEquals("Rs 12,34,567", money(123_456_700, "PKR"))
        assertEquals("৳12,34,567", money(123_456_700, "BDT"))
        assertEquals("Rs 12,34,567", money(123_456_700, "NPR"))
        assertEquals("Rs 1,234,567", money(123_456_700, "LKR"))
        assertEquals("$100,000", money(10_000_000, "USD"))
        assertEquals("€1,234,567", money(123_456_700, "EUR"))
        assertEquals("$999,999,999.99", money(99_999_999_999, "USD"))
        listOf("INR", "PKR", "BDT", "NPR").forEach { assertTrue(it, Currency.of(it).indianGrouping) }
        listOf("USD", "LKR", "EUR", "JPY").forEach { assertFalse(it, Currency.of(it).indianGrouping) }
    }

    @Test
    fun thousandsGrouping() {
        assertEquals("0", Format.groupThousands("0"))
        assertEquals("999", Format.groupThousands("999"))
        assertEquals("1,000", Format.groupThousands("1000"))
        assertEquals("100,000", Format.groupThousands("100000"))
        assertEquals("1,234,567", Format.groupThousands("1234567"))
        assertEquals("999,999,999", Format.groupThousands("999999999"))
    }

    @Test
    fun decimalsOnlyWhenNotZero() {
        assertEquals("$4.2", money(420, "USD"))
        assertEquals("$59.75", money(5975, "USD"))
        assertEquals("$0.05", money(5, "USD"))
        assertEquals("$0", money(0, "USD"))
        assertEquals("CHF 1,250.5", money(125_050, "CHF"))
        assertEquals("kr 0.5", money(50, "DKK"))
    }

    @Test
    fun perDayIsWhole() {
        assertEquals("$1,766", Format.moneyWhole(176_583, Currency.of("USD")))
        assertEquals("CHF 1,765", Format.moneyWhole(176_549, Currency.of("CHF")))
        assertEquals("Rs 1,00,000", Format.moneyWhole(9_999_950, Currency.of("NPR")))
    }

    @Test
    fun unknownOrMissingCodes() {
        assertEquals("XYZ 42,380", money(4_238_000, "XYZ"))
        assertEquals("$42,380", money(4_238_000, "usd"))
        assertEquals(Currency.INR, Currency.of(null))
        assertEquals(Currency.INR, Currency.of(""))
    }

    @Test
    fun typedAmountGroupsByCurrency() {
        assertEquals("12,34,567.5", AmountEntry.display("1234567.5", Currency.of("INR")))
        assertEquals("1,234,567.5", AmountEntry.display("1234567.5", Currency.of("USD")))
        assertEquals("100,000", AmountEntry.display("100000", Currency.of("CHF")))
        assertEquals("0", AmountEntry.display("", Currency.of("USD")))
        assertEquals("4.", AmountEntry.display("4.", Currency.of("USD")))
    }
}
