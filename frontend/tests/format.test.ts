import { describe, expect, it } from 'vitest'
import {
  eventDay,
  eventMonth,
  formatEventDate,
  formatINR,
} from '../src/utils/format'

describe('format utils', () => {
  it('formats a valid datetime in sentence case', () => {
    const formatted = formatEventDate('2026-12-25T19:00:00Z')
    expect(formatted).not.toContain('undefined')
    expect(formatted).not.toContain('NaN')
  })

  it('never renders undefined/NaN for an invalid datetime', () => {
    expect(formatEventDate('not-a-date')).not.toContain('undefined')
    expect(formatEventDate('not-a-date')).not.toContain('NaN')
    expect(eventDay('not-a-date')).not.toContain('undefined')
    expect(eventMonth('not-a-date')).not.toContain('undefined')
  })

  it('renders the month in sentence case, not tracked uppercase', () => {
    expect(eventMonth('2026-12-25T19:00:00Z')).toBe('Dec')
  })

  it('never renders NaN for a non-numeric price', () => {
    expect(formatINR('not-a-number')).not.toContain('NaN')
  })
})
