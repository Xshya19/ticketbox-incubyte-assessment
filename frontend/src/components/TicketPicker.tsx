import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { EventItem } from '../api/events'
import { formatINR } from '../utils/format'

interface TicketPickerProps {
  event: EventItem
  onConfirm: (count: number) => void
}

/**
 * Stepper ticket picker. Typing never rewrites the field mid-keystroke:
 * out-of-range input is flagged, and the value is clamped on blur, on
 * stepper use, or when Book is pressed — so the booked count is always
 * the count the user can see. The total is announced from a static
 * visually-hidden summary; the visible amount animates subtly.
 */
export default function TicketPicker({ event, onConfirm }: TicketPickerProps) {
  const max = event.seats_available
  const [count, setCount] = useState(1)
  const [inputValue, setInputValue] = useState('1')
  const [overLimit, setOverLimit] = useState(false)
  const message = overLimit ? `Choose up to ${max} ${max === 1 ? 'ticket' : 'tickets'}.` : ''
  const [entered, setEntered] = useState(false)
  const previousMax = useRef(max)

  useEffect(() => {
    // Inventory can change while the event detail page is open. Keep the
    // visible selection and the next booking action within the latest limit.
    const previousInventory = previousMax.current
    if (previousInventory === max) return
    previousMax.current = max
    const typedCount = Number(inputValue)
    if (count > max || (inputValue !== '' && Number.isFinite(typedCount) && typedCount > max)) {
      setCount(max)
      setInputValue(String(max))
      setOverLimit(true)
    } else if (overLimit) {
      if (inputValue !== '' && Number.isFinite(typedCount) && Math.trunc(typedCount) >= 1) {
        setCount(Math.trunc(typedCount))
      }
      setOverLimit(false)
    }
  }, [count, inputValue, max, overLimit])

  useEffect(() => {
    const timer = window.setTimeout(() => setEntered(true), 0)
    return () => window.clearTimeout(timer)
  }, [])

  const clamp = (value: number): number => {
    if (value > max) {
      setOverLimit(true)
      return max
    }
    setOverLimit(false)
    return Math.max(1, value)
  }

  const parsedInput = (): number | null => {
    const parsed = Math.trunc(Number(inputValue))
    return inputValue === '' || !Number.isFinite(parsed) ? null : parsed
  }

  /** Clamp and commit whatever is in the field; returns the count to book. */
  const commitInput = (): number => {
    const parsed = parsedInput()
    if (parsed === null) {
      setInputValue(String(count))
      return count
    }
    const next = clamp(parsed)
    setCount(next)
    setInputValue(String(next))
    return next
  }

  const handleInput = (raw: string) => {
    setInputValue(raw)
    if (raw === '') {
      setOverLimit(false)
      return
    }
    const parsed = Math.trunc(Number(raw))
    if (Number.isNaN(parsed)) return
    if (parsed > max) {
      setOverLimit(true)
      return
    }
    if (parsed >= 1) {
      setCount(parsed)
      setOverLimit(false)
    }
  }

  const handleStep = (amount: number) => {
    const base = parsedInput() ?? count
    const next = clamp(base + amount)
    setCount(next)
    setInputValue(String(next))
  }

  const stepButtonClass =
    'tb-secondary flex h-11 w-11 shrink-0 items-center justify-center px-0 motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]'

  const isFree = Number(event.ticket_price) === 0
  const unit = isFree ? 'Free' : formatINR(event.ticket_price)
  const total = isFree ? 'Free' : formatINR(event.ticket_price, count)
  const summary = `${unit} × ${count} = ${total}`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label="Decrease tickets"
          disabled={count <= 1}
          onClick={() => handleStep(-1)}
          className={stepButtonClass}
        >
          <Minus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
        <label htmlFor="ticket-count" className="sr-only">
          Number of tickets
        </label>
        <input
          id="ticket-count"
          name="tickets"
          type="number"
          inputMode="numeric"
          aria-describedby={message ? 'ticket-count-message' : undefined}
          min={1}
          max={max}
          value={inputValue}
          onChange={(e) => handleInput(e.target.value)}
          onBlur={commitInput}
          className="tb-field min-h-11 min-w-14 flex-1 px-3 py-2 text-center font-display text-lg font-bold tabular-nums"
        />
        <button
          type="button"
          aria-label="Increase tickets"
          disabled={count >= max}
          onClick={() => handleStep(1)}
          className={stepButtonClass}
        >
          <Plus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
      </div>
      {message && (
        <p id="ticket-count-message" role="status" aria-live="polite" className="text-sm font-medium text-stage-warning">
          {message}
        </p>
      )}
      <div className="border-t border-white/15 py-3" aria-live="polite">
        <p className="text-xs font-semibold text-stage-copy">Total</p>
        <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 tabular-nums">
          <span className="sr-only">{summary}</span>
          <span aria-hidden="true" className="text-sm text-stage-copy/85">{unit} × {count} =</span>
          <span
            key={total}
            aria-hidden="true"
            className={`[overflow-wrap:anywhere] font-display text-2xl font-bold text-white ${entered ? 'digit-subtle' : ''}`}
          >
            {total}
          </span>
        </p>
      </div>
      <button
        type="button"
        onClick={() => onConfirm(commitInput())}
        className="tb-primary min-h-12 w-full motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.98]"
      >
        Book {count} {count === 1 ? 'ticket' : 'tickets'}
      </button>
    </div>
  )
}
