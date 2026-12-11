import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createEvent,
  getEvent,
  updateEvent,
  type EventInput,
  type EventItem,
} from '../api/events'
import { parseApiError } from '../utils/formErrors'
import { useToast } from '../hooks/useToast'
import Skeleton from './Skeleton'

const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'other']

const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/

const inputClass =
  'min-h-11 w-full border border-control-edge bg-card px-3 py-2 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:text-sm'

const labelClass = 'mb-1 block text-sm font-medium'

function toDateTimeLocal(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  // Local getters, not UTC ones: a `datetime-local` value is parsed back
  // as local time on submit, so only local getters make the round-trip
  // identity. UTC getters shifted the event by the UTC offset on every
  // edit save (5.5 hours earlier in IST).
  // Include the seconds (and step={1} on the input): datetime-local is
  // minute-precision by default, so a stored date_time with non-zero
  // seconds used to lose them on any edit save.
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

interface FormFields {
  code: string
  name: string
  venue: string
  category: string
  dateTime: string
  price: string
  seats: string
}

/** Field error key -> input id, in DOM order (focus goes to the first). */
const FOCUS_ORDER: Array<readonly [string, string]> = [
  ['code', 'event-code'],
  ['name', 'event-name'],
  ['venue', 'event-venue'],
  ['category', 'event-category'],
  ['date_time', 'event-date-time'],
  ['ticket_price', 'event-price'],
  ['seats_available', 'event-seats'],
]

const EMPTY_FIELDS: FormFields = {
  code: '',
  name: '',
  venue: '',
  category: 'concert',
  dateTime: '',
  price: '',
  seats: '',
}

/**
 * Create / edit event form. Edit mode is driven by the `:id` route param:
 * the form pre-fills from the event and submits a full PUT. The code field
 * auto-uppercases and is validated live against `^[A-Z0-9-]{3,20}$`.
 * Field errors come from the API `details` map; the top-level message is
 * shown only when there are no field errors, so a message never appears twice.
 * Required fields are also validated client-side before submit, so an empty
 * date shows a field error instead of throwing and empty price/seats never
 * submit as 0.
 */
export default function AdminEventForm() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [fields, setFields] = useState<FormFields>(EMPTY_FIELDS)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [focusFieldId, setFocusFieldId] = useState<string | null>(null)

  // After a failed save, move focus to the first invalid field so
  // keyboard and screen-reader users land on the problem, in DOM order.
  useEffect(() => {
    if (!focusFieldId) return
    document.getElementById(focusFieldId)?.focus()
    setFocusFieldId(null)
  }, [focusFieldId, fieldErrors])

  const focusFirstInvalid = (errors: Record<string, string>) => {
    const first = FOCUS_ORDER.find(([key]) => errors[key])
    if (first) setFocusFieldId(first[1])
  }

  const {
    data: event,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['event', id],
    queryFn: () => getEvent(id ?? ''),
    staleTime: 30_000,
    enabled: isEdit,
  })

  // Prefill once per event id: a background refetch (React Query
  // refetches on window focus) used to rewrite every field and wipe
  // edits typed since the first prefill. Keyed by id so navigating
  // to a different event still pre-fills it.
  const prefilledForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!event || prefilledForRef.current === event.id) return
    prefilledForRef.current = event.id
    setFields({
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      dateTime: toDateTimeLocal(event.date_time),
      price: event.ticket_price,
      seats: String(event.seats_available),
    })
  }, [event])

  const save = useMutation<EventItem, Error, EventInput>({
    mutationFn: (payload) =>
      isEdit && id ? updateEvent(id, payload) : createEvent(payload),
    onSuccess: (_data, payload) => {
      // Refresh every event list (dashboard + admin table) so the new or
      // edited event shows up without waiting for the 30 s staleTime.
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      showToast(
        isEdit
          ? `Updated event ${payload.name}`
          : `Created event ${payload.name}`,
      )
      navigate('/admin')
    },
    onError: (err) => {
      const parsed = parseApiError(err)
      if (Object.keys(parsed.fields).length > 0) {
        setFieldErrors(parsed.fields)
        focusFirstInvalid(parsed.fields)
        setGeneralError(null)
      } else {
        setFieldErrors({})
        setGeneralError(parsed.message)
      }
    },
  })

  if (isEdit && isLoading) {
    return (
      <main className="mx-auto max-w-[720px] bg-paper px-6 py-8 font-sans text-ink">
        <Skeleton variant="panel" label="Loading event" />
      </main>
    )
  }

  if (isEdit && (isError || !event)) {
    return (
      <main className="mx-auto max-w-[720px] bg-paper px-6 py-8 font-sans text-ink">
        <p className="font-display text-xl font-bold">
          Couldn&apos;t load this event.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-4 inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Retry
        </button>
      </main>
    )
  }

  const codeValid = fields.code === '' || CODE_PATTERN.test(fields.code)

  const set =
    (key: keyof FormFields) =>
    (
      e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    ) => {
      setFields((prev) => ({ ...prev, [key]: e.target.value }))
    }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (save.isPending) return
    // Validate every required field client-side before building the
    // payload: an empty date used to throw `RangeError` from
    // `new Date('').toISOString()`, and empty price/seats silently
    // submitted as 0.00 / 0 via `Number('')`.
    const errors: Record<string, string> = {}
    if (!CODE_PATTERN.test(fields.code)) {
      errors.code =
        'Code must be 3 to 20 characters: uppercase letters, numbers and hyphens.'
    }
    if (fields.name.trim() === '') {
      errors.name = 'Event name is required.'
    }
    if (fields.venue.trim() === '') {
      errors.venue = 'Venue is required.'
    }
    if (fields.dateTime.trim() === '') {
      errors.date_time = 'Date and time is required.'
    } else if (Number.isNaN(new Date(fields.dateTime).getTime())) {
      errors.date_time = 'Enter a valid date and time.'
    }
    if (fields.price.trim() === '') {
      errors.ticket_price = 'Ticket price is required.'
    } else if (Number.isNaN(Number(fields.price)) || Number(fields.price) < 0) {
      errors.ticket_price = 'Ticket price must be 0 or more.'
    }
    if (fields.seats.trim() === '') {
      errors.seats_available = 'Seats available is required.'
    } else if (
      !Number.isInteger(Number(fields.seats)) ||
      Number(fields.seats) < 0
    ) {
      errors.seats_available =
        'Seats available must be a whole number of 0 or more.'
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      focusFirstInvalid(errors)
      setGeneralError(null)
      return
    }
    setFieldErrors({})
    setGeneralError(null)
    save.mutate({
      code: fields.code,
      name: fields.name,
      venue: fields.venue,
      category: fields.category,
      date_time: new Date(fields.dateTime).toISOString(),
      ticket_price: Number(fields.price).toFixed(2),
      seats_available: Number(fields.seats),
    })
  }

  const fieldError = (key: string, inputId: string) =>
    fieldErrors[key] ? (
      <p
        id={`${inputId}-error`}
        role="alert"
        className="mt-1 text-xs font-medium text-danger"
      >
        {fieldErrors[key]}
      </p>
    ) : null

  // Pairs each input with its error text for assistive technology:
  // aria-invalid plus aria-describedby pointing at the message below it.
  const errorProps = (key: string, inputId: string) =>
    fieldErrors[key]
      ? {
          'aria-invalid': true as const,
          'aria-describedby': `${inputId}-error`,
        }
      : { 'aria-invalid': undefined, 'aria-describedby': undefined }

  return (
    <main className="mx-auto max-w-[720px] bg-paper px-6 py-8 font-sans text-ink">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        {isEdit ? 'Edit event' : 'Add event'}
      </h1>
      <p className="mt-1 text-sm text-muted">
        {isEdit
          ? `Editing ${event?.name ?? ''}.`
          : 'Create a new event for sale.'}
      </p>

      <form
        onSubmit={submit}
        noValidate
        className="mt-6 flex flex-col gap-5 border border-line bg-card p-6"
      >
        {generalError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {generalError}
          </p>
        )}

        <div>
          <label htmlFor="event-code" className={labelClass}>
            Event code
          </label>
          <input
            id="event-code"
            name="code"
            type="text"
            maxLength={20}
            spellCheck={false}
            value={fields.code}
            onChange={(e) =>
              setFields((prev) => ({
                ...prev,
                code: e.target.value.toUpperCase(),
              }))
            }
            className={inputClass}
            aria-describedby={[
              'event-code-hint',
              codeValid && fieldErrors.code ? 'event-code-error' : null,
            ]
              .filter(Boolean)
              .join(' ') || undefined}
            aria-invalid={!codeValid || Boolean(fieldErrors.code)}
          />
          {codeValid ? (
            <p id="event-code-hint" className="mt-1 text-xs text-muted">
              3 to 20 characters: uppercase letters, numbers and hyphens.
            </p>
          ) : (
            <p
              id="event-code-hint"
              role="alert"
              className="mt-1 text-xs font-medium text-danger"
            >
              Code must be 3 to 20 characters: uppercase letters, numbers and
              hyphens.
            </p>
          )}
          {/* API code errors (e.g. duplicate) only render when the pattern
              itself is valid — otherwise the pattern alert above already
              carries the message and showing both would duplicate it. */}
          {codeValid && fieldError('code', 'event-code')}
        </div>

        <div>
          <label htmlFor="event-name" className={labelClass}>
            Event name
          </label>
          <input
            id="event-name"
            name="name"
            type="text"
            maxLength={200}
            value={fields.name}
            onChange={set('name')}
            className={inputClass}
            {...errorProps('name', 'event-name')}
          />
          {fieldError('name', 'event-name')}
        </div>

        <div>
          <label htmlFor="event-venue" className={labelClass}>
            Venue
          </label>
          <input
            id="event-venue"
            name="venue"
            type="text"
            maxLength={200}
            value={fields.venue}
            onChange={set('venue')}
            className={inputClass}
            {...errorProps('venue', 'event-venue')}
          />
          {fieldError('venue', 'event-venue')}
        </div>

        <div>
          <label htmlFor="event-category" className={labelClass}>
            Category
          </label>
          <select
            id="event-category"
            name="category"
            value={fields.category}
            onChange={set('category')}
            className={inputClass}
            {...errorProps('category', 'event-category')}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {fieldError('category', 'event-category')}
        </div>

        <div>
          <label htmlFor="event-date-time" className={labelClass}>
            Date and time
          </label>
          <input
            id="event-date-time"
            name="date_time"
            type="datetime-local"
            step={1}
            value={fields.dateTime}
            onChange={set('dateTime')}
            className={inputClass}
            {...errorProps('date_time', 'event-date-time')}
          />
          {fieldError('date_time', 'event-date-time')}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="event-price" className={labelClass}>
              Ticket price (₹)
            </label>
            <input
              id="event-price"
              name="ticket_price"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={fields.price}
              onChange={set('price')}
              className={inputClass}
              {...errorProps('ticket_price', 'event-price')}
            />
            {fieldError('ticket_price', 'event-price')}
          </div>

          <div>
            <label htmlFor="event-seats" className={labelClass}>
              Seats available
            </label>
            <input
              id="event-seats"
              name="seats_available"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={fields.seats}
              onChange={set('seats')}
              className={inputClass}
              {...errorProps('seats_available', 'event-seats')}
            />
            {fieldError('seats_available', 'event-seats')}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="inline-flex min-h-11 items-center border border-control-edge bg-transparent px-4 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending}
            className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            {save.isPending
              ? 'Saving…'
              : isEdit
                ? 'Save changes'
                : 'Create event'}
          </button>
        </div>
      </form>
    </main>
  )
}
