import { describe, expect, it } from 'vitest'
import {
  CURRENCIES,
  currencyLabel,
  currencySymbol,
  formatCount,
  formatDateField,
  formatDayHeader,
  formatMoney,
  formatMonthTitle,
  formatPerDay,
  formatShare,
  formatSpentIn,
  formatTime,
  moneyPrefix,
} from './format'

const now = new Date(2026, 11, 24, 13, 42)

describe('formatMoney', () => {
  it('uses Indian grouping', () => {
    expect(formatMoney(4238000, 'INR')).toBe('₹42,380')
    expect(formatMoney(10000000, 'INR')).toBe('₹1,00,000')
    expect(formatMoney(1234567800, 'INR')).toBe('₹1,23,45,678')
    expect(formatMoney(0, 'INR')).toBe('₹0')
    expect(formatMoney(48000, 'INR')).toBe('₹480')
  })
  it('shows hundredths only when not zero, trailing zeros removed', () => {
    expect(formatMoney(420, 'INR')).toBe('₹4.2')
    expect(formatMoney(5975, 'INR')).toBe('₹59.75')
    expect(formatMoney(5, 'INR')).toBe('₹0.05')
    expect(formatMoney(10000050, 'INR')).toBe('₹1,00,000.5')
  })
  it('rounds the per-day average to a whole number', () => {
    expect(formatPerDay(176583, 'INR')).toBe('₹1,766 a day')
    expect(formatPerDay(176549, 'INR')).toBe('₹1,765 a day')
    expect(formatPerDay(0, 'INR')).toBe('₹0 a day')
  })
})

describe('formatMoney in other currencies', () => {
  it('uses thousands grouping outside INR, PKR, BDT and NPR', () => {
    expect(formatMoney(10000000, 'USD')).toBe('$100,000')
    expect(formatMoney(4238000, 'EUR')).toBe('€42,380')
    expect(formatMoney(123456789900, 'JPY')).toBe('¥1,234,567,899')
    expect(formatMoney(99900, 'GBP')).toBe('£999')
    expect(formatMoney(100000, 'AUD')).toBe('A$1,000')
    expect(formatMoney(0, 'USD')).toBe('$0')
  })
  it('uses Indian grouping for PKR, BDT and NPR too', () => {
    expect(formatMoney(10000000, 'PKR')).toBe('Rs 1,00,000')
    expect(formatMoney(1234567800, 'BDT')).toBe('৳1,23,45,678')
    expect(formatMoney(10000000, 'NPR')).toBe('Rs 1,00,000')
    // LKR shares the symbol but not the grouping.
    expect(formatMoney(10000000, 'LKR')).toBe('Rs 100,000')
  })
  it('puts a space after a symbol that ends in a letter', () => {
    expect(formatMoney(4238000, 'CHF')).toBe('CHF 42,380')
    expect(formatMoney(4238000, 'SEK')).toBe('kr 42,380')
    expect(formatMoney(4238000, 'PLN')).toBe('zł 42,380')
    expect(formatMoney(4238000, 'KES')).toBe('KSh 42,380')
    expect(formatMoney(4238000, 'AED')).toBe('AED 42,380')
    expect(formatMoney(4238000, 'ZAR')).toBe('R 42,380')
    expect(formatMoney(4238000, 'BRL')).toBe('R$42,380')
    expect(formatMoney(4238000, 'EGP')).toBe('E£42,380')
    expect(moneyPrefix('HKD')).toBe('HK$')
    expect(moneyPrefix('IDR')).toBe('Rp ')
  })
  it('shows decimals only when not zero, in every currency', () => {
    expect(formatMoney(5975, 'USD')).toBe('$59.75')
    expect(formatMoney(420, 'CHF')).toBe('CHF 4.2')
    expect(formatMoney(100000050, 'EUR')).toBe('€1,000,000.5')
    expect(formatMoney(5, 'NOK')).toBe('kr 0.05')
    expect(formatMoney(-150, 'USD')).toBe('-$1.5')
  })
  it('rounds the per-day average to a whole number', () => {
    expect(formatPerDay(176583, 'USD')).toBe('$1,766 a day')
    expect(formatPerDay(12345650, 'SEK')).toBe('kr 123,457 a day')
  })
})

describe('currencies', () => {
  it('has the 36 currencies of docs/api.md, INR first', () => {
    expect(CURRENCIES).toHaveLength(36)
    expect(CURRENCIES[0]).toEqual({ code: 'INR', symbol: '₹' })
    expect(new Set(CURRENCIES.map((c) => c.code)).size).toBe(36)
  })
  it('labels the select with code and symbol', () => {
    expect(currencyLabel('INR')).toBe('INR ₹')
    expect(currencyLabel('NZD')).toBe('NZD NZ$')
    expect(currencyLabel('CHF')).toBe('CHF')
  })
  it('falls back to the code for a currency it does not know', () => {
    expect(currencySymbol('XYZ')).toBe('XYZ')
    expect(formatMoney(100000, 'XYZ')).toBe('XYZ 1,000')
  })
})

describe('formatShare', () => {
  it('shows one decimal', () => {
    expect(formatShare(0.4247)).toBe('42.5%')
    expect(formatShare(0.1708)).toBe('17.1%')
    expect(formatShare(0.0285)).toBe('2.9%')
    expect(formatShare(1)).toBe('100.0%')
    expect(formatShare(0)).toBe('0.0%')
  })
})

describe('counts and months', () => {
  it('formats counts', () => {
    expect(formatCount(46)).toBe('46 payments')
    expect(formatCount(1)).toBe('1 payment')
    expect(formatCount(0)).toBe('0 payments')
  })
  it('formats months', () => {
    expect(formatMonthTitle('2026-12')).toBe('December 2026')
    expect(formatMonthTitle('2027-01')).toBe('January 2027')
    expect(formatSpentIn('2026-12')).toBe('Spent in December')
  })
})

describe('dates and times', () => {
  it('formats the day header', () => {
    expect(formatDayHeader(new Date(2026, 11, 24, 9, 5), now)).toBe('24 December · Today')
    expect(formatDayHeader(new Date(2026, 11, 23, 9, 5), now)).toBe('23 December')
    expect(formatDayHeader(new Date(2025, 11, 24, 9, 5), now)).toBe('24 December 2025')
  })
  it('formats times', () => {
    expect(formatTime(new Date(2026, 11, 24, 13, 10))).toBe('1:10 pm')
    expect(formatTime(new Date(2026, 11, 24, 10, 42))).toBe('10:42 am')
    expect(formatTime(new Date(2026, 11, 24, 0, 5))).toBe('12:05 am')
    expect(formatTime(new Date(2026, 11, 24, 12, 0))).toBe('12:00 pm')
  })
  it('formats the date field', () => {
    expect(formatDateField(new Date(2026, 11, 24, 13, 42), now)).toBe('Today, 1:42 pm')
    expect(formatDateField(new Date(2026, 11, 23, 19, 30), now)).toBe('23 Dec, 7:30 pm')
    expect(formatDateField(new Date(2025, 11, 23, 19, 30), now)).toBe('23 Dec 2025, 7:30 pm')
    expect(formatDateField(new Date(2026, 8, 3, 7, 0), now)).toBe('3 Sep, 7:00 am')
  })
})
