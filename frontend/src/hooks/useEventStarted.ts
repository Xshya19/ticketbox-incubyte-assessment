import { useEffect, useReducer } from 'react'

const MAX_TIMEOUT_MS = 2_147_483_647

export function eventHasStarted(dateTime: string): boolean {
  return Date.parse(dateTime) <= Date.now()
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
    document.addEventListener('visibilitychange', checkStartTime)
    window.addEventListener('pageshow', checkStartTime)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkStartTime)
      window.removeEventListener('pageshow', checkStartTime)
    }
  }, [startTime, started])

  return started
}
