// Formatting rules from docs/ui-rules.md ("Formatting").

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// ---- Money ----------------------------------------------------------------

/** The currencies an install can use, in the order of the table in docs/api.md ("Currencies"). */
export const CURRENCIES: readonly { code: string; symbol: string }[] = [
  { code: 'INR', symbol: '₹' }, { code: 'USD', symbol: '$' }, { code: 'EUR', symbol: '€' }, { code: 'GBP', symbol: '£' },
  { code: 'JPY', symbol: '¥' }, { code: 'CNY', symbol: '¥' }, { code: 'AUD', symbol: 'A$' }, { code: 'CAD', symbol: 'C$' },
  { code: 'NZD', symbol: 'NZ$' }, { code: 'SGD', symbol: 'S$' }, { code: 'HKD', symbol: 'HK$' }, { code: 'CHF', symbol: 'CHF' },
  { code: 'SEK', symbol: 'kr' }, { code: 'NOK', symbol: 'kr' }, { code: 'DKK', symbol: 'kr' }, { code: 'PLN', symbol: 'zł' },
  { code: 'AED', symbol: 'AED' }, { code: 'SAR', symbol: 'SAR' }, { code: 'ILS', symbol: '₪' }, { code: 'TRY', symbol: '₺' },
  { code: 'ZAR', symbol: 'R' }, { code: 'NGN', symbol: '₦' }, { code: 'KES', symbol: 'KSh' }, { code: 'EGP', symbol: 'E£' },
  { code: 'BRL', symbol: 'R$' }, { code: 'MXN', symbol: 'MX$' }, { code: 'IDR', symbol: 'Rp' }, { code: 'MYR', symbol: 'RM' },
  { code: 'PHP', symbol: '₱' }, { code: 'THB', symbol: '฿' }, { code: 'VND', symbol: '₫' }, { code: 'KRW', symbol: '₩' },
  { code: 'PKR', symbol: 'Rs' }, { code: 'BDT', symbol: '৳' }, { code: 'LKR', symbol: 'Rs' }, { code: 'NPR', symbol: 'Rs' },
]

/** Before setup the install has no currency yet; the mockups show ₹. */
export const DEFAULT_CURRENCY = 'INR'

const SYMBOLS = new Map(CURRENCIES.map((c) => [c.code, c.symbol]))
const INDIAN_GROUPING = new Set(['INR', 'PKR', 'BDT', 'NPR'])

/** `INR` → `₹`. A code this build does not know (a newer server) is shown as the code itself. */
export function currencySymbol(code: string): string {
  return SYMBOLS.get(code) ?? code
}

/** What the currency select shows: `INR ₹`, and just `CHF` when the symbol is the code. */
export function currencyLabel(code: string): string {
  const symbol = currencySymbol(code)
  return symbol === code ? code : `${code} ${symbol}`
}

/** Symbol plus the space a symbol ending in a letter needs: `₹`, `A$`, `CHF `, `kr `. */
export function moneyPrefix(code: string): string {
  const symbol = currencySymbol(code)
  return /\p{L}$/u.test(symbol) ? `${symbol} ` : symbol
}

/** 100000 → `1,00,000` (Indian) or `100,000` (thousands). */
function group(whole: number, indian: boolean): string {
  const digits = String(whole)
  if (digits.length <= 3) return digits
  const last3 = digits.slice(-3)
  const rest = digits.slice(0, -3)
  const size = indian ? 2 : 3
  const parts: string[] = []
  for (let end = rest.length; end > 0; end -= size) parts.unshift(rest.slice(Math.max(0, end - size), end))
  return `${parts.join(',')},${last3}`
}

/**
 * `₹42,380`, `₹1,00,000`, `$100,000`, `CHF 42,380`, `₹4.2`, `₹59.75`.
 * Decimals only when not zero, trailing zeros removed. Grouping is Indian for INR, PKR, BDT and NPR.
 */
export function formatMoney(minor: number, currency: string): string {
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(Math.round(minor))
  const whole = Math.floor(abs / 100)
  const cents = abs % 100
  let out = `${sign}${moneyPrefix(currency)}${group(whole, INDIAN_GROUPING.has(currency))}`
  if (cents !== 0) out += '.' + String(cents).padStart(2, '0').replace(/0+$/, '')
  return out
}

/** Rounded to a whole number: `₹1,766`. */
export function formatMoneyWhole(minor: number, currency: string): string {
  return formatMoney(Math.round(minor / 100) * 100, currency)
}

/** `₹1,766 a day` */
export function formatPerDay(minor: number, currency: string): string {
  return `${formatMoneyWhole(minor, currency)} a day`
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
