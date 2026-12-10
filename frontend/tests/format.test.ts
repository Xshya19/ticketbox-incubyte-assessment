// Event dates are stored UTC but displayed local (plan §2.5), so pin
// this file to Asia/Kolkata: 13:30 UTC is 19:00 IST on the same day,
// and 22:30 UTC on the 19th is 04:00 IST on the 20th.
process.env.TZ = 'Asia/Kolkata'

import { describe, expect, it } from 'vitest'
import { eventDay, eventMonth, formatEventDate } from '../src/utils/format'

describe('formatEventDate (local time)', () => {
  it('renders the local time, not UTC', () => {
    expect(formatEventDate('2026-12-20T13:30:00Z')).toBe(
      'Sun, 20 Dec · 7:00 PM',
    )
  })

  it('renders the local day when UTC and local fall on different days', () => {
    expect(formatEventDate('2026-12-19T22:30:00Z')).toBe(
      'Sun, 20 Dec · 4:00 AM',
    )
    expect(eventDay('2026-12-19T22:30:00Z')).toBe('20')
    expect(eventMonth('2026-12-19T22:30:00Z')).toBe('DEC')
  })

  it('renders the local day and month for the stub card', () => {
    expect(eventDay('2026-12-20T13:30:00Z')).toBe('20')
    expect(eventMonth('2026-12-20T13:30:00Z')).toBe('DEC')
  })
})
