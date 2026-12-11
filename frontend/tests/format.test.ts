// Event dates are stored UTC but displayed local (plan §2.5), so pin
// this file to Asia/Kolkata: 13:30 UTC is 19:00 IST on the same day,
// and 22:30 UTC on the 19th is 04:00 IST on the 20th.
process.env.TZ = 'Asia/Kolkata'

import { describe, expect, it } from 'vitest'
import { eventDay, eventMonth, formatEventDate, formatINR } from '../src/utils/format'

describe('formatINR', () => {
  it('preserves every digit of a large booking total from the API', () => {
    expect(formatINR('214748364678525163.53')).toBe('₹2,14,74,83,64,67,85,25,163.53')
  })

  it('multiplies a decimal ticket price by a large quantity exactly', () => {
    expect(formatINR('99999999.99', 2_147_483_647)).toBe('₹2,14,74,83,64,67,85,25,163.53')
  })

  it('uses Indian digit grouping and omits trailing decimal zeros', () => {
    expect(formatINR('123456.00')).toBe('₹1,23,456')
    expect(formatINR('123456.50')).toBe('₹1,23,456.5')
    expect(formatINR(123456.75)).toBe('₹1,23,456.75')
    expect(formatINR('250.50', 4)).toBe('₹1,002')
    expect(formatINR('0.01', 3)).toBe('₹0.03')
  })
})

describe('formatEventDate (local time)', () => {
  it('renders the local time, not UTC', () => {
    expect(formatEventDate('2026-12-20T13:30:00Z')).toBe(
      'Sun, 20 Dec at 7:00 PM',
    )
  })

  it('renders the local day when UTC and local fall on different days', () => {
    expect(formatEventDate('2026-12-19T22:30:00Z')).toBe(
      'Sun, 20 Dec at 4:00 AM',
    )
    expect(eventDay('2026-12-19T22:30:00Z')).toBe('20')
    expect(eventMonth('2026-12-19T22:30:00Z')).toBe('DEC')
  })

  it('renders the local day and month for the stub card', () => {
    expect(eventDay('2026-12-20T13:30:00Z')).toBe('20')
    expect(eventMonth('2026-12-20T13:30:00Z')).toBe('DEC')
  })
})
