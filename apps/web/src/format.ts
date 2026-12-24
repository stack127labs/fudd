// Formatting rules from docs/ui-rules.md ("Formatting").

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const groupIN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** `₹42,380`, `₹1,00,000`, `₹4.2`, `₹59.75`. Paise only when not zero, trailing zeros removed. */
export function formatMoney(minor: number): string {
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(Math.round(minor))
  const rupees = Math.floor(abs / 100)
  const paise = abs % 100
  let out = `${sign}₹${groupIN.format(rupees)}`
  if (paise !== 0) out += '.' + String(paise).padStart(2, '0').replace(/0+$/, '')
  return out
}

/** Whole rupees, rounded: `₹1,766`. */
export function formatMoneyWhole(minor: number): string {
  return formatMoney(Math.round(minor / 100) * 100)
}

/** `₹1,766 a day` */
export function formatPerDay(minor: number): string {
  return `${formatMoneyWhole(minor)} a day`
}

/** share 0.4247 → `42.5%` (one decimal). */
export function formatShare(share: number): string {
  const basisPoints = Math.round(share * 10000)
  const tenths = Math.round(basisPoints / 10)
  return `${(tenths / 10).toFixed(1)}%`
}

/** `46 payments`, `1 payment` */
export function formatCount(n: number): string {
  return `${n} ${n === 1 ? 'payment' : 'payments'}`
}

/** `2026-12` → `December 2026` */
export function formatMonthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

/** `2026-12` → `Spent in December` */
export function formatSpentIn(month: string): string {
  const m = Number(month.split('-')[1])
  return `Spent in ${MONTHS[m - 1]}`
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** `24 December · Today`, `23 December`, `24 December 2025` */
export function formatDayHeader(d: Date, now: Date = new Date()): string {
  let out = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  if (d.getFullYear() !== now.getFullYear()) out += ` ${d.getFullYear()}`
  if (sameDay(d, now)) out += ' · Today'
  return out
}

/** `1:10 pm`, `10:42 am`, `12:05 am` */
export function formatTime(d: Date): string {
  const h = d.getHours()
  const m = d.getMinutes()
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

/** `Today, 1:42 pm`, `23 Dec, 7:30 pm`, `23 Dec 2025, 7:30 pm` */
export function formatDateField(d: Date, now: Date = new Date()): string {
  if (sameDay(d, now)) return `Today, ${formatTime(d)}`
  let day = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
  if (d.getFullYear() !== now.getFullYear()) day += ` ${d.getFullYear()}`
  return `${day}, ${formatTime(d)}`
}
