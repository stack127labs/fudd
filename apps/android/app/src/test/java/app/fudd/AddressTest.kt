package app.fudd

import app.fudd.logic.Address
import org.junit.Assert.assertEquals
import org.junit.Test

class AddressTest {
    @Test
    fun addsHttpsWhenNoSchemeIsTyped() {
        assertEquals("https://example.com", Address.clean("example.com"))
        assertEquals("https://fudd.example.com/money", Address.clean("fudd.example.com/money"))
        assertEquals("https://192.168.1.5:8787", Address.clean("192.168.1.5:8787"))
    }

    @Test
    fun keepsATypedScheme() {
        assertEquals("http://192.168.1.5:8787", Address.clean("http://192.168.1.5:8787"))
        assertEquals("https://example.com", Address.clean("https://example.com"))
        assertEquals("HTTP://example.com", Address.clean("HTTP://example.com"))
    }

    @Test
    fun removesTrailingSlashesAndSpaces() {
        assertEquals("https://example.com", Address.clean("example.com/"))
        assertEquals("https://example.com", Address.clean("https://example.com///"))
        assertEquals("http://192.168.1.5:8787", Address.clean("  http://192.168.1.5:8787/  "))
        assertEquals("https://example.com/fudd", Address.clean("https://example.com/fudd/"))
    }

    @Test
    fun nothingTypedStaysAsItIs() {
        assertEquals("https://", Address.clean("https://"))
        assertEquals("https://", Address.clean("  https://  "))
        assertEquals("", Address.clean("   "))
    }
}
