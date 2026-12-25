package app.fudd

import app.fudd.logic.AmountEntry
import app.fudd.logic.Currency
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AmountEntryTest {

    private fun type(keys: String, start: String = ""): String =
        keys.fold(start) { acc, k -> if (k == '<') AmountEntry.backspace(acc) else AmountEntry.press(acc, k) }

    @Test
    fun digitsAndPoint() {
        assertEquals("350", type("350"))
        assertEquals("59.75", type("59.75"))
        assertEquals("0.5", type(".5"))
        assertEquals("4.", type("4."))
    }

    @Test
    fun atMostTwoDecimals() {
        assertEquals("1.23", type("1.234"))
        assertEquals("1.23", type("1.23.4"))
    }

    @Test
    fun onePointOnly() {
        assertEquals("1.5", type("1..5"))
    }

    @Test
    fun atMostNineIntegerDigits() {
        assertEquals("123456789", type("1234567890"))
        assertEquals("123456789.99", type("123456789.99"))
    }

    @Test
    fun leadingZeros() {
        assertEquals("0", type("0"))
        assertEquals("0", type("00"))
        assertEquals("5", type("05"))
        assertEquals("0.05", type("0.05"))
    }

    @Test
    fun backspace() {
        assertEquals("35", type("350<"))
        assertEquals("", type("3<"))
        assertEquals("", type("<"))
        assertEquals("4", type("4.<"))
        assertEquals("", type("0.<"))
        assertEquals("1.2", type("1.25<"))
    }

    @Test
    fun displayShowsZeroAndGroups() {
        assertEquals("0", AmountEntry.display("", Currency.INR))
        assertEquals("350", AmountEntry.display("350", Currency.INR))
        assertEquals("12,34,567.5", AmountEntry.display("1234567.5", Currency.INR))
        assertEquals("4.", AmountEntry.display("4.", Currency.INR))
        assertEquals("1,00,000", AmountEntry.display("100000", Currency.INR))
    }

    @Test
    fun minorConversions() {
        assertEquals(0, AmountEntry.toMinor(""))
        assertEquals(35_000, AmountEntry.toMinor("350"))
        assertEquals(420, AmountEntry.toMinor("4.2"))
        assertEquals(5975, AmountEntry.toMinor("59.75"))
        assertEquals(400, AmountEntry.toMinor("4."))
        assertEquals(99_999_999_999, AmountEntry.toMinor("999999999.99"))
        assertEquals("899", AmountEntry.fromMinor(89_900))
        assertEquals("4.2", AmountEntry.fromMinor(420))
        assertEquals("59.75", AmountEntry.fromMinor(5975))
        assertEquals("0.05", AmountEntry.fromMinor(5))
        assertEquals("", AmountEntry.fromMinor(0))
        for (m in listOf(1L, 5L, 50L, 420L, 5975L, 89_900L, 99_999_999_999L)) {
            assertEquals(m, AmountEntry.toMinor(AmountEntry.fromMinor(m)))
            assertTrue(AmountEntry.isValid(AmountEntry.fromMinor(m)))
        }
    }
}
