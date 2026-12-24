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

    /** Paise to "₹42,380", "₹4.2", "₹59.75". Paise only when not zero, trailing zeros removed. */
    fun money(minor: Long): String {
        val sign = if (minor < 0) "-" else ""
        val abs = kotlin.math.abs(minor)
        val rupees = abs / 100
        val paise = abs % 100
        val base = "$sign₹" + groupIndian(rupees.toString())
        if (paise == 0L) return base
        return base + "." + paise.toString().padStart(2, '0').trimEnd('0')
    }

    /** Paise rounded half-up to whole rupees: 176583 -> "₹1,766". */
    fun moneyWhole(minor: Long): String {
        val rupees = BigDecimal.valueOf(minor).movePointLeft(2).setScale(0, RoundingMode.HALF_UP).toLong()
        return money(rupees * 100)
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
