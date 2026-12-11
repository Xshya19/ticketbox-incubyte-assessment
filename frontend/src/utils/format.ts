/** Shared display formatting. Datetimes are stored UTC (backend ISO
 * 8601 Z) but displayed in the viewer's local time (plan §2.5), so
 * these use local getters — UTC getters showed a 19:00 IST event as
 * 13:30 everywhere except the (correctly local) edit form. Weekday and
 * month names come from Intl instead of hand-rolled tables, and every
 * formatter guards against invalid input instead of rendering
 * "undefined, NaN:NaN". */

/** NZ-style taxonomy: each category carries a colour block plus its
 * written label, reused identically on every surface. */
export const CATEGORY_BLOCK: Record<string, string> = {
  concert: 'bg-primary',
  conference: 'bg-teal',
  sports: 'bg-ink',
  theatre: 'bg-amber',
  other: 'bg-control-edge',
}

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-IN', { weekday: 'short' })
const MONTH_FORMAT = new Intl.DateTimeFormat('en-IN', { month: 'short' })

/** Format API decimal strings using exact paise arithmetic for whole-ticket quantities. */
export function formatINR(value: string | number, quantity = 1): string {
  const decimal = typeof value === 'string' && /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
  if (!decimal || !Number.isSafeInteger(quantity)) {
    const amount = Number(value) * quantity
    if (!Number.isFinite(amount)) return '—'
    return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
  }

  const [, sign, rupees, paise = ''] = decimal
  const totalPaise = BigInt(rupees + paise.padEnd(2, '0')) * BigInt(Math.abs(quantity))
  const negative = (sign === '-') !== (quantity < 0 || Object.is(quantity, -0))
  const whole = (totalPaise / 100n).toLocaleString('en-IN')
  const fraction = String(totalPaise % 100n).padStart(2, '0').replace(/0+$/, '')
  return `₹${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

/** Unit-price display: zero reads "Free" (never a red ₹0), corrupt
 * data reads "—" rather than silently looking free. */
export function formatPrice(value: string | number): string {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'
  if (amount === 0) return 'Free'
  return formatINR(value)
}

export function formatEventDate(dateTime: string): string {
  const d = new Date(dateTime)
  if (Number.isNaN(d.getTime())) return 'Date to be announced'
  const hour24 = d.getHours()
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  const ampm = hour24 < 12 ? 'AM' : 'PM'
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${WEEKDAY_FORMAT.format(d)}, ${d.getDate()} ${MONTH_FORMAT.format(d)} at ${hour12}:${minutes} ${ampm}`
}

const TIME_FORMAT = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

/** Time only (e.g. "3:34 pm"), for listings whose date index already
 * shows the day and month. */
export function formatEventTime(dateTime: string): string {
  const d = new Date(dateTime)
  return Number.isNaN(d.getTime()) ? '' : TIME_FORMAT.format(d)
}

export function eventDay(dateTime: string): string {
  const d = new Date(dateTime)
  return Number.isNaN(d.getTime()) ? '–' : String(d.getDate())
}

export function eventMonth(dateTime: string): string {
  const d = new Date(dateTime)
  return Number.isNaN(d.getTime()) ? '' : MONTH_FORMAT.format(d)
}
