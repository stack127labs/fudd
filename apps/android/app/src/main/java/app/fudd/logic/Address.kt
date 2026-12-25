package app.fudd.logic

/** The server address typed on the Connect screen. */
object Address {
    /** What the field starts with. */
    const val START = "https://"

    /**
     * "example.com" -> "https://example.com", "https://example.com/" -> "https://example.com".
     * A scheme that was typed is kept, so "http://192.168.1.5:8787" stays as it is.
     */
    fun clean(input: String): String {
        val trimmed = input.trim()
        val hasScheme = Regex("^[A-Za-z][A-Za-z0-9+.-]*://").containsMatchIn(trimmed)
        val full = if (hasScheme || trimmed.isEmpty()) trimmed else START + trimmed
        // "https://" alone stays as it is (it is not an address, and fails to connect).
        return full.trimEnd('/').let { if (it.endsWith(":")) full else it }
    }
}
