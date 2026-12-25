package app.fudd

import app.fudd.logic.EventLines
import org.junit.Assert.assertEquals
import org.junit.Test

class EventLinesTest {
    private fun events(text: String): List<String> {
        val lines = EventLines()
        return text.split("\n").mapNotNull { lines.feed(it) }
    }

    @Test
    fun readsTheServersStream() {
        val stream = "retry: 3000\nevent: ready\ndata: 0\n\nevent: ping\ndata: 1\n\nevent: changed\ndata: 1\n\n: note\n\nevent: changed\ndata: 2\n\n"
        assertEquals(listOf("ready", "ping", "changed", "changed"), events(stream))
    }

    @Test
    fun anEventIsNotDoneBeforeItsBlankLine() {
        assertEquals(emptyList<String>(), events("event: changed\ndata: 1"))
    }

    @Test
    fun skipsCommentsAndEventsWithoutANameOrData() {
        assertEquals(emptyList<String>(), events(": ping\n\ndata: 5\n\nevent: changed\n\nevent: changed\ndata:\n\n"))
    }

    @Test
    fun oneEventDoesNotLeakIntoTheNext() {
        assertEquals(listOf("changed"), events("event: changed\ndata: 1\n\ndata: 2\n\n"))
    }

    @Test
    fun acceptsFieldsWithoutTheSpace() {
        assertEquals(listOf("changed"), events("event:changed\ndata:1\n\n"))
    }
}
