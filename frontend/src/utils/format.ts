/** Shared display formatting. All datetimes are UTC (backend ISO 8601 Z). */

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

export function formatINR(value: string | number): string {
  const n = Number(value)
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

export function formatEventDate(dateTime: string): string {
  const d = new Date(dateTime)
  const hour24 = d.getUTCHours()
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  const ampm = hour24 < 12 ? 'AM' : 'PM'
  const minutes = String(d.getUTCMinutes()).padStart(2, '0')
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${hour12}:${minutes} ${ampm}`
}

export function eventDay(dateTime: string): string {
  return String(new Date(dateTime).getUTCDate())
}

export function eventMonth(dateTime: string): string {
  return MONTHS[new Date(dateTime).getUTCMonth()].toUpperCase()
}
