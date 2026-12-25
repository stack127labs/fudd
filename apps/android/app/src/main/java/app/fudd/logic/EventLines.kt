package app.fudd.logic

/**
 * Reads the server's change stream (Server-Sent Events) one line at a time.
 * [feed] returns the name of an event when the line completes one, otherwise null.
 * Comment lines (the server's keep-alive) and events without data are skipped, as a browser does.
 */
class EventLines {
    private var name: String? = null
    private var hasData = false

    fun feed(line: String): String? {
        if (line.isEmpty()) {
            val done = name.takeIf { hasData }
            name = null
            hasData = false
            return done
        }
        if (line.startsWith(":")) return null
        val colon = line.indexOf(':')
        val field = if (colon < 0) line else line.substring(0, colon)
        val value = if (colon < 0) "" else line.substring(colon + 1).removePrefix(" ")
        when (field) {
            "event" -> name = value
            "data" -> if (value.isNotEmpty()) hasData = true
        }
        return null
    }
}
