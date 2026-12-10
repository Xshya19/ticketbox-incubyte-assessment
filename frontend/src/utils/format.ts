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

export function formatINR(value: string | number): string {
  const n = Number(value)
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

export function formatEventDate(dateTime: string): string {
  const d = new Date(dateTime)
  const hour24 = d.getHours()
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  const ampm = hour24 < 12 ? 'AM' : 'PM'
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} · ${hour12}:${minutes} ${ampm}`
}

export function eventDay(dateTime: string): string {
  return String(new Date(dateTime).getDate())
}

export function eventMonth(dateTime: string): string {
  return MONTHS[new Date(dateTime).getMonth()].toUpperCase()
}
