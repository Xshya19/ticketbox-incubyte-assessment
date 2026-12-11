import type { Location } from 'react-router-dom'

export function returnPathState({ pathname, search, hash }: Location) {
  return { returnTo: pathname + search + hash }
}

/** Auth navigation resumes only an internal TicketBox route. */
export function authReturnPath(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('returnTo' in state)) {
    return '/'
  }
  const { returnTo } = state
  return typeof returnTo === 'string' &&
    returnTo.startsWith('/') &&
    !returnTo.startsWith('//') &&
    !returnTo.includes('\\') &&
    !/[\t\r\n]/.test(returnTo)
    ? returnTo
    : '/'
}
