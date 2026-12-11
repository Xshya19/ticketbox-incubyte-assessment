/** Shared display formatting. Datetimes are stored UTC (backend ISO
 * 8601 Z) but displayed in the viewer's local time (plan §2.5), so
 * these use local getters — UTC getters showed a 19:00 IST event as
 * 13:30 everywhere except the (correctly local) edit form. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Format API decimal strings using exact paise arithmetic for whole-ticket quantities. */
export function formatINR(value: string | number, quantity = 1): string {
  const decimal = typeof value === 'string' && /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
  if (!decimal || !Number.isSafeInteger(quantity)) {
    const amount = Number(value) * quantity
    return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
  }

  const [, sign, rupees, paise = ''] = decimal
  const totalPaise = BigInt(rupees + paise.padEnd(2, '0')) * BigInt(Math.abs(quantity))
  const negative = (sign === '-') !== (quantity < 0 || Object.is(quantity, -0))
  const whole = (totalPaise / 100n).toLocaleString('en-IN')
  const fraction = String(totalPaise % 100n).padStart(2, '0').replace(/0+$/, '')
  return `₹${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

export function formatEventDate(dateTime: string): string {
  const d = new Date(dateTime)
  const hour24 = d.getHours()
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  const ampm = hour24 < 12 ? 'AM' : 'PM'
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} at ${hour12}:${minutes} ${ampm}`
}

export function eventDay(dateTime: string): string {
  return String(new Date(dateTime).getDate())
}

export function eventMonth(dateTime: string): string {
  return MONTHS[new Date(dateTime).getMonth()].toUpperCase()
}
