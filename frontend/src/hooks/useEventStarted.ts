import { useEffect, useReducer } from 'react'

const MAX_TIMEOUT_MS = 2_147_483_647

export function eventHasStarted(dateTime: string): boolean {
  return Date.parse(dateTime) <= Date.now()
}

/**
 * Shared visibility/pageshow hub: dashboards mount one hook instance per
 * card, but the global listeners are registered once for all of them
 * (and removed again when the last subscriber unmounts).
 */
const subscribers = new Set<() => void>()

function notifySubscribers() {
  subscribers.forEach((notify) => notify())
}

function subscribe(notify: () => void): () => void {
  subscribers.add(notify)
  if (subscribers.size === 1) {
    document.addEventListener('visibilitychange', notifySubscribers)
    window.addEventListener('pageshow', notifySubscribers)
  }
  return () => {
    subscribers.delete(notify)
    if (subscribers.size === 0) {
      document.removeEventListener('visibilitychange', notifySubscribers)
      window.removeEventListener('pageshow', notifySubscribers)
    }
  }
}

/** Update cached event state at the booking cutoff without refetching it. */
export function useEventStarted(
  dateTime?: string,
  serverHasStarted = false,
): boolean {
  const startTime = dateTime === undefined ? NaN : Date.parse(dateTime)
  const started = serverHasStarted || startTime <= Date.now()
  const [, renderAtCutoff] = useReducer((version: number) => version + 1, 0)

  useEffect(() => {
    if (started || !Number.isFinite(startTime)) return

    let timer: number | undefined
    const checkStartTime = () => {
      window.clearTimeout(timer)
      const remaining = startTime - Date.now()
      if (remaining <= 0) {
        renderAtCutoff()
        return
      }
      timer = window.setTimeout(
        checkStartTime,
        Math.min(remaining, MAX_TIMEOUT_MS),
      )
    }

    checkStartTime()
    const unsubscribe = subscribe(checkStartTime)
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [startTime, started])

  return started
}
