import { describe, expect, it } from 'vitest'
import {
  amountToMinor,
  categoryStats,
  chipOrder,
  clockParts,
  emojiChoices,
  EMOJIS,
  groupByDay,
  minorToAmount,
  monthCells,
  nextAmount,
  shiftMonth,
  withClock,
  withDay,
} from './logic'
import type { Category, Payment } from './types'

const cat = (id: string, position: number, recentCount: number): Category => ({
  id, name: id, emoji: '📦', color: '#9A8F8A', isDefault: false, position, recentCount,
})

describe('amount input', () => {
  it('accepts digits and one decimal point', () => {
    expect(nextAmount('350', '35')).toBe('350')
    expect(nextAmount('59.7', '59.')).toBe('59.7')
    expect(nextAmount('59.75', '59.7')).toBe('59.75')
    expect(nextAmount('', '5')).toBe('')
  })
  it('rejects a third decimal, a second point and letters', () => {
    expect(nextAmount('59.755', '59.75')).toBe('59.75')
    expect(nextAmount('5.9.', '5.9')).toBe('5.9')
    expect(nextAmount('5a', '5')).toBe('5')
    expect(nextAmount('-5', '5')).toBe('5')
  })
  it('allows at most 9 digits before the point', () => {
    expect(nextAmount('123456789', '12345678')).toBe('123456789')
    expect(nextAmount('1234567890', '123456789')).toBe('123456789')
    expect(nextAmount('123456789.99', '123456789.9')).toBe('123456789.99')
  })
  it('cleans leading zeros, a leading point, spaces and commas', () => {
    expect(nextAmount('05', '0')).toBe('5')
    expect(nextAmount('.', '')).toBe('0.')
    expect(nextAmount('0.5', '0.')).toBe('0.5')
    expect(nextAmount('1,250', '')).toBe('1250')
  })
  it('converts to and from hundredths', () => {
    expect(amountToMinor('')).toBe(0)
    expect(amountToMinor('0')).toBe(0)
    expect(amountToMinor('350')).toBe(35000)
    expect(amountToMinor('59.75')).toBe(5975)
    expect(amountToMinor('4.2')).toBe(420)
    expect(amountToMinor('4.')).toBe(400)
    expect(amountToMinor('999999999.99')).toBe(99999999999)
    expect(minorToAmount(89900)).toBe('899')
    expect(minorToAmount(5975)).toBe('59.75')
    expect(minorToAmount(420)).toBe('4.2')
    expect(minorToAmount(5)).toBe('0.05')
  })
})

describe('months and dates', () => {
  it('shifts months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', -1)).toBe('2026-11')
  })
  it('lays out a month for the picker', () => {
    // December 2026 starts on a Tuesday and has 31 days.
    const dec = monthCells(2026, 11)
    expect(dec.slice(0, 3)).toEqual([null, null, 1])
    expect(dec).toHaveLength(2 + 31)
    // February 2026 starts on a Sunday and has 28 days.
    expect(monthCells(2026, 1)).toEqual(Array.from({ length: 28 }, (_, i) => i + 1))
    expect(monthCells(2028, 1)).toHaveLength(2 + 29)
  })
  it('reads and sets 12-hour time', () => {
    expect(clockParts(new Date(2026, 11, 23, 0, 5))).toEqual({ hour: 12, minute: 5, pm: false })
    expect(clockParts(new Date(2026, 11, 23, 12, 0))).toEqual({ hour: 12, minute: 0, pm: true })
    expect(clockParts(new Date(2026, 11, 23, 19, 30))).toEqual({ hour: 7, minute: 30, pm: true })
    const d = new Date(2026, 11, 23, 13, 42, 17)
    expect(withClock(d, 7, 30, true)).toEqual(new Date(2026, 11, 23, 19, 30, 17))
    expect(withClock(d, 12, 0, false)).toEqual(new Date(2026, 11, 23, 0, 0, 17))
    expect(withClock(d, 12, 15, true)).toEqual(new Date(2026, 11, 23, 12, 15, 17))
  })
  it('changes the day and keeps the time', () => {
    expect(withDay(new Date(2026, 11, 24, 13, 42, 17), 2027, 0, 5)).toEqual(new Date(2027, 0, 5, 13, 42, 17))
  })
})

describe('chip order', () => {
  const cats = [cat('rent', 0, 20), cat('groc', 1, 30), cat('food', 2, 40), cat('bill', 3, 12), cat('othr', 7, 0), cat('heal', 6, 12)]
  it('sorts by recentCount, ties by position', () => {
    expect(chipOrder(cats).map((c) => c.id)).toEqual(['food', 'groc', 'rent', 'bill', 'heal', 'othr'])
  })
  it('moves the edited payment category to the front', () => {
    expect(chipOrder(cats, 'heal').map((c) => c.id)).toEqual(['heal', 'food', 'groc', 'rent', 'bill', 'othr'])
    expect(chipOrder(cats, 'food').map((c) => c.id)).toEqual(['food', 'groc', 'rent', 'bill', 'heal', 'othr'])
  })
})

describe('category stats', () => {
  it('keeps summary order and scales bars to the largest total', () => {
    const cats = [cat('a', 0, 0), cat('b', 1, 0)]
    const stats = categoryStats(
      [
        { categoryId: 'b', totalMinor: 1000, paymentCount: 2, share: 0.8 },
        { categoryId: 'a', totalMinor: 250, paymentCount: 1, share: 0.2 },
        { categoryId: 'gone', totalMinor: 1, paymentCount: 1, share: 0 },
      ],
      cats,
    )
    expect(stats.map((s) => [s.categoryId, s.ratio])).toEqual([['b', 1], ['a', 0.25]])
  })
})

describe('emoji choices', () => {
  it('uses the fixed list, replacing the last one with an unknown current emoji', () => {
    expect(emojiChoices()).toEqual(EMOJIS)
    expect(emojiChoices('🍕')).toEqual(EMOJIS)
    const c = emojiChoices('🐶')
    expect(c).toHaveLength(14)
    expect(c[13]).toBe('🐶')
    expect(c[12]).toBe('🎁')
  })
})

describe('groupByDay', () => {
  const p = (id: string, amountMinor: number, paidAt: Date, createdAt = paidAt): Payment => ({
    id, amountMinor, categoryId: 'x', note: '', paidAt: paidAt.toISOString(), createdAt: createdAt.toISOString(), updatedAt: createdAt.toISOString(),
  })
  it('groups by local day, newest first, with day totals', () => {
    const groups = groupByDay([
      p('metro', 6000, new Date(2026, 11, 24, 9, 5)),
      p('auto', 14000, new Date(2026, 11, 23, 9, 20)),
      p('lunch', 48000, new Date(2026, 11, 24, 13, 10)),
      p('veg', 125000, new Date(2026, 11, 24, 10, 42)),
      p('late', 100, new Date(2026, 11, 23, 23, 59)),
    ])
    expect(groups.map((g) => g.key)).toEqual(['2026-12-24', '2026-12-23'])
    expect(groups[0].payments.map((x) => x.id)).toEqual(['lunch', 'veg', 'metro'])
    expect(groups[0].totalMinor).toBe(179000)
    expect(groups[1].payments.map((x) => x.id)).toEqual(['late', 'auto'])
    expect(groups[1].totalMinor).toBe(14100)
  })
  it('breaks paidAt ties by createdAt, newest first', () => {
    const t = new Date(2026, 11, 24, 9, 0)
    const g = groupByDay([p('old', 1, t, new Date(2026, 11, 24, 9, 1)), p('new', 1, t, new Date(2026, 11, 24, 9, 2))])
    expect(g[0].payments.map((x) => x.id)).toEqual(['new', 'old'])
  })
  it('returns nothing for no payments', () => {
    expect(groupByDay([])).toEqual([])
  })
})
