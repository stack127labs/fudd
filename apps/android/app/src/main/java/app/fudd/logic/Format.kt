package app.fudd.logic

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth

/** Display strings from docs/ui-rules.md "Formatting". Pure functions, no locale lookups. */
object Format {

    private val monthNames = arrayOf(
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    )
    private val monthShort = arrayOf(
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    )

    /** "1234567" -> "12,34,567" (Indian grouping). Input must be digits only. */
    fun groupIndian(digits: String): String {
        if (digits.length <= 3) return digits
        val last3 = digits.takeLast(3)
        var rest = digits.dropLast(3)
        val parts = ArrayList<String>()
        while (rest.length > 2) {
            parts.add(0, rest.takeLast(2))
            rest = rest.dropLast(2)
        }
        if (rest.isNotEmpty()) parts.add(0, rest)
        return parts.joinToString(",") + "," + last3
    }

    /** "1234567" -> "1,234,567" (thousands). Input must be digits only. */
    fun groupThousands(digits: String): String =
        digits.reversed().chunked(3).joinToString(",").reversed()

    /** Digits grouped the way [currency] writes them. */
    fun group(digits: String, currency: Currency): String =
        if (currency.indianGrouping) groupIndian(digits) else groupThousands(digits)

    /**
     * Hundredths to "₹42,380", "$4.2", "CHF 59.75", "kr 1,250.5". Decimals only when not zero,
     * trailing zeros removed. A symbol that ends in a letter gets a space.
     */
    fun money(minor: Long, currency: Currency): String {
        val sign = if (minor < 0) "-" else ""
        val abs = kotlin.math.abs(minor)
        val whole = abs / 100
        val cents = abs % 100
        val base = sign + currency.prefix + group(whole.toString(), currency)
        if (cents == 0L) return base
        return base + "." + cents.toString().padStart(2, '0').trimEnd('0')
    }

    /** Hundredths rounded half-up to a whole number: 176583 -> "₹1,766". */
    fun moneyWhole(minor: Long, currency: Currency): String {
        val whole = BigDecimal.valueOf(minor).movePointLeft(2).setScale(0, RoundingMode.HALF_UP).toLong()
        return money(whole * 100, currency)
    }

    /** 0.4247 -> "42.5%". Always one decimal. */
    fun share(share: Double): String =
        BigDecimal.valueOf(share).movePointRight(2).setScale(1, RoundingMode.HALF_UP).toPlainString() + "%"

    fun paymentCount(n: Int): String = if (n == 1) "1 payment" else "$n payments"

    fun monthTitle(month: YearMonth): String = "${monthNames[month.monthValue - 1]} ${month.year}"

    fun spentIn(month: YearMonth): String = "Spent in ${monthNames[month.monthValue - 1]}"

    /** "24 December", "24 December · Today", "24 December 2025". */
    fun dayHeader(date: LocalDate, today: LocalDate): String {
        val sb = StringBuilder()
        sb.append(date.dayOfMonth).append(' ').append(monthNames[date.monthValue - 1])
        if (date.year != today.year) sb.append(' ').append(date.year)
        if (date == today) sb.append(" · Today")
        return sb.toString()
    }

    /** "1:10 pm", "12:05 am". */
    fun time(time: LocalTime): String {
        val h = time.hour % 12
        val hour = if (h == 0) 12 else h
        val ampm = if (time.hour < 12) "am" else "pm"
        return "$hour:${time.minute.toString().padStart(2, '0')} $ampm"
    }

    /** "Today, 1:42 pm", "23 Dec, 7:30 pm", "23 Dec 2025, 7:30 pm". */
    fun dateChip(dateTime: LocalDateTime, today: LocalDate): String {
        val date = dateTime.toLocalDate()
        val day = when {
            date == today -> "Today"
            date.year != today.year -> "${date.dayOfMonth} ${monthShort[date.monthValue - 1]} ${date.year}"
            else -> "${date.dayOfMonth} ${monthShort[date.monthValue - 1]}"
        }
        return "$day, ${time(dateTime.toLocalTime())}"
    }

    fun categoryCount(n: Int): String = paymentCount(n) + " this month"
}

/**
 * The install's currency (docs/api.md, Currencies). It only decides how amounts are written;
 * every currency keeps up to 2 decimals.
 */
data class Currency(val code: String, val symbol: String) {
    /** Indian digit grouping (`1,00,000`) instead of thousands (`100,000`). */
    val indianGrouping: Boolean get() = code in INDIAN

    /** What goes before the number: the symbol, plus a space when it ends in a letter. */
    val prefix: String get() = if (symbol.lastOrNull()?.isLetter() == true) "$symbol " else symbol

    companion object {
        private val INDIAN = setOf("INR", "PKR", "BDT", "NPR")

        private val SYMBOLS = mapOf(
            "INR" to "₹", "USD" to "$", "EUR" to "€", "GBP" to "£",
            "JPY" to "¥", "CNY" to "¥", "AUD" to "A$", "CAD" to "C$",
            "NZD" to "NZ$", "SGD" to "S$", "HKD" to "HK$", "CHF" to "CHF",
            "SEK" to "kr", "NOK" to "kr", "DKK" to "kr", "PLN" to "zł",
            "AED" to "AED", "SAR" to "SAR", "ILS" to "₪", "TRY" to "₺",
            "ZAR" to "R", "NGN" to "₦", "KES" to "KSh", "EGP" to "E£",
            "BRL" to "R$", "MXN" to "MX$", "IDR" to "Rp", "MYR" to "RM",
            "PHP" to "₱", "THB" to "฿", "VND" to "₫", "KRW" to "₩",
            "PKR" to "Rs", "BDT" to "৳", "LKR" to "Rs", "NPR" to "Rs",
        )

        val INR = Currency("INR", "₹")

        /** The currency for a code from the server. A code this build does not know shows as itself. */
        fun of(code: String?): Currency {
            val c = code?.trim()?.uppercase().orEmpty()
            if (c.isEmpty()) return INR
            return Currency(c, SYMBOLS[c] ?: c)
        }
    }
}
