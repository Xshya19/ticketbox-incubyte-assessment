import { useState, type FormEvent } from 'react'
import { useAddSeats } from '../hooks/useAddSeats'
import type { EventItem } from '../api/events'

const inputClass =
  'min-h-11 w-20 border border-control-edge bg-card px-2 py-2 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:text-sm'

/**
 * Inline add-seats control for one admin table row: a number input plus
 * an "Add seats" button. Validates an integer ≥ 1 client-side; on success
 * the row refreshes via the `['events']` invalidation in useAddSeats.
 */
export default function AddSeatsControl({
  event,
  idSuffix = 'default',
}: {
  event: EventItem
  idSuffix?: string
}) {
  const [seats, setSeats] = useState('')
  const [error, setError] = useState<string | null>(null)
  const addSeats = useAddSeats()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    // The button is disabled while pending, but Enter submits the
    // form anyway — guard here so a second submit cannot double-add.
    if (addSeats.isPending) return
    const n = Number(seats)
    if (seats.trim() === '' || !Number.isInteger(n) || n < 1) {
      setError('Enter a whole number of 1 or more.')
      return
    }
    setError(null)
    addSeats.mutate(
      { eventId: event.id, seats: n, eventName: event.name },
      { onSuccess: () => setSeats('') },
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <label htmlFor={`add-seats-${event.id}-${idSuffix}`} className="sr-only">
        Seats to add for {event.name}
      </label>
      <input
        id={`add-seats-${event.id}-${idSuffix}`}
        name="seats"
        type="number"
        step={1}
        inputMode="numeric"
        value={seats}
        onChange={(e) => setSeats(e.target.value)}
        placeholder="Seats"
        className={inputClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? `add-seats-${event.id}-${idSuffix}-error` : undefined
        }
      />
      <button
        type="submit"
        disabled={addSeats.isPending}
        className="inline-flex min-h-11 items-center border border-control-edge bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
      >
        Add seats
      </button>
      {error && (
        <p
          id={`add-seats-${event.id}-${idSuffix}-error`}
          role="alert"
          className="w-full text-xs font-medium text-danger"
        >
          {error}
        </p>
      )}
    </form>
  )
}
