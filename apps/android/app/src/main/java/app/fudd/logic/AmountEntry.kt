package app.fudd.logic

/**
 * The amount typed on the keypad, kept as the raw string the person typed
 * ("", "35", "4.", "59.75"). Empty means zero.
 * Rules: digits and one decimal point, at most 2 decimals and 9 digits before the point.
 */
object AmountEntry {
    const val MAX_INT_DIGITS = 9
    const val MAX_DECIMALS = 2

    fun press(current: String, key: Char): String {
        val dot = current.indexOf('.')
        return when {
            key == '.' -> when {
                dot >= 0 -> current
                current.isEmpty() -> "0."
                else -> "$current."
            }
            key.isDigit() -> when {
                dot >= 0 -> if (current.length - dot - 1 >= MAX_DECIMALS) current else current + key
                current == "0" || current.isEmpty() -> if (key == '0') "0" else key.toString()
                current.length >= MAX_INT_DIGITS -> current
                else -> current + key
            }
            else -> current
        }
    }

    fun backspace(current: String): String {
        val next = current.dropLast(1)
        return if (next == "0") "" else next
    }

    /** "59.75" -> 5975, "4." -> 400, "" -> 0. */
    fun toMinor(entry: String): Long {
        if (entry.isEmpty()) return 0
        val dot = entry.indexOf('.')
        val intPart = if (dot >= 0) entry.substring(0, dot) else entry
        val frac = if (dot >= 0) entry.substring(dot + 1) else ""
        val rupees = intPart.ifEmpty { "0" }.toLong()
        val paise = frac.padEnd(2, '0').take(2).toLong()
        return rupees * 100 + paise
    }

    /** 89900 -> "899", 420 -> "4.2", 5975 -> "59.75", 0 -> "". */
    fun fromMinor(minor: Long): String {
        if (minor <= 0) return ""
        val rupees = minor / 100
        val paise = minor % 100
        if (paise == 0L) return rupees.toString()
        return "$rupees." + paise.toString().padStart(2, '0').trimEnd('0')
    }

    /** What the big number shows: "" -> "0", "1234567.5" -> "12,34,567.5", "4." -> "4.". */
    fun display(entry: String): String {
        if (entry.isEmpty()) return "0"
        val dot = entry.indexOf('.')
        val intPart = if (dot >= 0) entry.substring(0, dot) else entry
        val grouped = Format.groupIndian(intPart.ifEmpty { "0" })
        return if (dot >= 0) grouped + entry.substring(dot) else grouped
    }

    fun isValid(entry: String): Boolean =
        entry.isEmpty() || Regex("^\\d{1,9}(\\.\\d{0,2})?$").matches(entry)
}
