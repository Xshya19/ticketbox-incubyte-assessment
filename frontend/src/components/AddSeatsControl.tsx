import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useAddSeats } from '../hooks/useAddSeats'
import type { EventItem } from '../api/events'

const inputClass = 'tb-field min-w-0 flex-1 px-2'

/**
 * Inline add-seats control for one admin table row: a number input plus
 * an "Add seats" button. Validates a positive integer before submitting.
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
    <form onSubmit={submit} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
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
        onChange={(e) => {
          setSeats(e.target.value)
          if (error) setError(null)
        }}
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
        className="tb-secondary inline-flex shrink-0 gap-2 px-3 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus aria-hidden="true" className="size-4 stroke-[1.8]" />
        Add seats
      </button>
      {error && (
        <p
          id={`add-seats-${event.id}-${idSuffix}-error`}
          role="alert"
          className="col-span-full text-xs font-medium text-danger"
        >
          {error}
        </p>
      )}
    </form>
  )
}
