import type { Category, CategoryTotal, Payment } from './types'

// ---- Amount entry -------------------------------------------------------

const AMOUNT_RE = /^\d{0,9}(\.\d{0,2})?$/

/**
 * Applies the amount-entry rules to a proposed new input value.
 * Digits and one decimal point, at most 2 decimals and 9 digits before the point.
 * Returns the cleaned value, or `prev` when the new value breaks a rule.
 */
export function nextAmount(proposed: string, prev: string): string {
  let v = proposed.replace(/[\s,]/g, '')
  if (v.startsWith('.')) v = '0' + v
  // Drop leading zeros ("007" → "7", "00.5" → "0.5").
  v = v.replace(/^0+(?=\d)/, '')
  if (!AMOUNT_RE.test(v)) return prev
  return v
}

/** "59.75" → 5975, "" → 0, "4.2" → 420, "4." → 400 */
export function amountToMinor(value: string): number {
  if (!value) return 0
  const [int, dec = ''] = value.split('.')
  return Number(int || '0') * 100 + Number((dec + '00').slice(0, 2))
}

/** 5975 → "59.75", 420 → "4.2", 89900 → "899" */
export function minorToAmount(minor: number): string {
  const whole = Math.floor(minor / 100)
  const hundredths = minor % 100
  if (hundredths === 0) return String(whole)
  return `${whole}.${String(hundredths).padStart(2, '0').replace(/0+$/, '')}`
}

// ---- Months -------------------------------------------------------------

export function monthOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const idx = y * 12 + (m - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
  } catch {
    return 'Asia/Kolkata'
  }
}

// ---- Date and time picker ------------------------------------------------

/** Day cells of a month (0 = January), Sunday first: blanks before day 1, then 1 to the last day. */
export function monthCells(year: number, month: number): (number | null)[] {
  const lead = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  return [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)]
}

/** A date's time on the 12-hour clock. */
export function clockParts(d: Date): { hour: number; minute: number; pm: boolean } {
  const h = d.getHours()
  return { hour: h % 12 === 0 ? 12 : h % 12, minute: d.getMinutes(), pm: h >= 12 }
}

/** The same day with a new 12-hour time. */
export function withClock(d: Date, hour: number, minute: number, pm: boolean): Date {
  const next = new Date(d)
  next.setHours((hour % 12) + (pm ? 12 : 0), minute)
  return next
}

/** Another day with the same time. */
export function withDay(d: Date, year: number, month: number, day: number): Date {
  return new Date(year, month, day, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
}

// ---- Categories ---------------------------------------------------------

/** Chips in the payment editor: recentCount desc, ties by position. Editing: the payment's category first. */
export function chipOrder(categories: Category[], frontId?: string): Category[] {
  const sorted = [...categories].sort((a, b) => b.recentCount - a.recentCount || a.position - b.position)
  if (!frontId) return sorted
  const i = sorted.findIndex((c) => c.id === frontId)
  if (i <= 0) return sorted
  const [front] = sorted.splice(i, 1)
  return [front, ...sorted]
}

export interface CategoryStat extends CategoryTotal {
  category: Category
  /** total / largest total, 0..1 */
  ratio: number
}

/** `summary.byCategory` order, joined with the categories. */
export function categoryStats(byCategory: CategoryTotal[], categories: Category[]): CategoryStat[] {
  const map = new Map(categories.map((c) => [c.id, c]))
  const max = byCategory.reduce((m, c) => Math.max(m, c.totalMinor), 0)
  const out: CategoryStat[] = []
  for (const t of byCategory) {
    const category = map.get(t.categoryId)
    if (!category) continue
    out.push({ ...t, category, ratio: max > 0 ? t.totalMinor / max : 0 })
  }
  return out
}

export function byPosition(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => a.position - b.position)
}

export const EMOJIS = ['🍔', '🍕', '☕', '🛒', '🏠', '🚌', '⛽', '🧾', '🛍️', '💊', '🎬', '✈️', '🎁', '📦']
export const COLORS = ['#F0803C', '#6FA644', '#4A86D9', '#8E6BC1', '#D9A520', '#D9588C', '#2FA39A', '#9A8F8A']

/** Emoji choices; a current emoji not in the list replaces the last one. */
export function emojiChoices(current?: string): string[] {
  if (!current || EMOJIS.includes(current)) return EMOJIS
  return [...EMOJIS.slice(0, -1), current]
}

// ---- Payment list -------------------------------------------------------

export interface DayGroup {
  key: string
  date: Date
  totalMinor: number
  payments: Payment[]
}

function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function newestFirst(a: Payment, b: Payment): number {
  const t = Date.parse(b.paidAt) - Date.parse(a.paidAt)
  if (t !== 0) return t
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

/** Groups by local day, newest day first, newest payment first; day total = sum of the rows given. */
export function groupByDay(payments: Payment[]): DayGroup[] {
  const groups = new Map<string, DayGroup>()
  for (const p of [...payments].sort(newestFirst)) {
    const date = new Date(p.paidAt)
    const key = dayKey(date)
    let g = groups.get(key)
    if (!g) {
      g = { key, date, totalMinor: 0, payments: [] }
      groups.set(key, g)
    }
    g.payments.push(p)
    g.totalMinor += p.amountMinor
  }
  return [...groups.values()]
}
