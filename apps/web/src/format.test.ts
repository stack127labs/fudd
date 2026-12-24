import { describe, expect, it } from 'vitest'
import {
  formatCount,
  formatDateField,
  formatDayHeader,
  formatMoney,
  formatMonthTitle,
  formatPerDay,
  formatShare,
  formatSpentIn,
  formatTime,
} from './format'

const now = new Date(2026, 11, 24, 13, 42)

describe('formatMoney', () => {
  it('uses Indian grouping', () => {
    expect(formatMoney(4238000)).toBe('₹42,380')
    expect(formatMoney(10000000)).toBe('₹1,00,000')
    expect(formatMoney(1234567800)).toBe('₹1,23,45,678')
    expect(formatMoney(0)).toBe('₹0')
    expect(formatMoney(48000)).toBe('₹480')
  })
  it('shows paise only when not zero, trailing zeros removed', () => {
    expect(formatMoney(420)).toBe('₹4.2')
    expect(formatMoney(5975)).toBe('₹59.75')
    expect(formatMoney(5)).toBe('₹0.05')
    expect(formatMoney(10000050)).toBe('₹1,00,000.5')
  })
  it('rounds the per-day average to whole rupees', () => {
    expect(formatPerDay(176583)).toBe('₹1,766 a day')
    expect(formatPerDay(176549)).toBe('₹1,765 a day')
    expect(formatPerDay(0)).toBe('₹0 a day')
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
