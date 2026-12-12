import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createEvent,
  getEvent,
  updateEvent,
  type EventItem,
  type EventUpdateInput,
} from '../api/events'
import { parseApiError } from '../utils/formErrors'
import { useToast } from '../hooks/useToast'
import { ArrowLeft, CalendarDays, MapPin, Ticket } from 'lucide-react'
import Skeleton from './Skeleton'

const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'other']

const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/

const inputClass = 'tb-field'

const labelClass = 'mb-2 block text-sm font-medium text-ink'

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
  const localValue = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.getSeconds() === 0 ? localValue : `${localValue}:${pad(d.getSeconds())}`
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
  const [inventoryRefreshFailed, setInventoryRefreshFailed] = useState(false)
  const [focusFieldId, setFocusFieldId] = useState<string | null>(null)
  const expectedSeatsAvailableRef = useRef<number | null>(null)
  const originalDateTimeRef = useRef<string | null>(null)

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
    expectedSeatsAvailableRef.current = event.seats_available
    originalDateTimeRef.current = event.date_time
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

  const save = useMutation<EventItem, Error, EventUpdateInput>({
    mutationFn: (payload) =>
      isEdit && id ? updateEvent(id, payload) : createEvent(payload),
    onSuccess: (savedEvent, payload) => {
      // Refresh every event list (dashboard + admin table) so the new or
      // edited event shows up without waiting for the 30 s staleTime.
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      if (isEdit && id) {
        queryClient.setQueryData(['event', id], savedEvent)
      }
      showToast(
        isEdit
          ? `Updated event ${payload.name}`
          : `Created event ${payload.name}`,
      )
      navigate('/admin')
    },
    onError: async (err) => {
      const parsed = parseApiError(err)
      if (Object.keys(parsed.fields).length > 0) {
        setFieldErrors(parsed.fields)
        focusFirstInvalid(parsed.fields)
        setGeneralError(null)
        return
      }
      setFieldErrors({})
      const errorCode =
        typeof err === 'object' && err !== null && 'response' in err
          ? (err as { response?: { data?: { error?: { code?: string } } } })
              .response?.data?.error?.code
          : undefined
      if (isEdit && errorCode === 'INVENTORY_CHANGED') {
        setInventoryRefreshFailed(true)
        const refreshed = await refetch()
        const currentSeats = refreshed.isSuccess
          ? refreshed.data?.seats_available
          : undefined
        setGeneralError(
          currentSeats === undefined
            ? `${parsed.message} Reload the event before trying again.`
            : `Inventory changed while you were editing. Current available seats: ${currentSeats}. Review the seat count, then save again.`,
        )
        if (currentSeats !== undefined) {
          expectedSeatsAvailableRef.current = currentSeats
          setInventoryRefreshFailed(false)
        } else {
          setGeneralError(
            'Inventory could not be refreshed. Keep a copy of your changes, then reload this page before saving.',
          )
        }
      } else {
        setGeneralError(parsed.message)
      }
    },
  })

  if (isEdit && isLoading) {
    return (
      <main className="tb-page max-w-[52rem] pt-2 sm:pt-3">
        <Skeleton variant="panel" label="Loading event" />
      </main>
    )
  }

  if (isEdit && !event) {
    return (
      <main className="tb-page max-w-[52rem] pt-2 sm:pt-3">
        <p className="font-display text-xl font-bold">
          Couldn&apos;t load this event.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="tb-primary mt-4"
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
    if (save.isPending || inventoryRefreshFailed) return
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
    const payload: EventUpdateInput = {
      code: fields.code,
      name: fields.name,
      venue: fields.venue,
      category: fields.category,
      date_time:
        isEdit &&
        originalDateTimeRef.current !== null &&
        fields.dateTime === toDateTimeLocal(originalDateTimeRef.current)
          ? originalDateTimeRef.current
          : new Date(fields.dateTime).toISOString(),
      ticket_price: Number(fields.price).toFixed(2),
      seats_available: Number(fields.seats),
    }
    if (isEdit && expectedSeatsAvailableRef.current !== null) {
      payload.expected_seats_available = expectedSeatsAvailableRef.current
    }
    save.mutate(payload)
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
    <main className="tb-page max-w-[52rem] pt-2 sm:pt-3">
      <Link to="/admin" className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-focus">
        <ArrowLeft size={17} aria-hidden="true" />
        Back to admin
      </Link>
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        {isEdit ? 'Edit event' : 'Add event'}
      </h1>
      {isEdit && (
        <p className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">
          Editing {event?.name}.
        </p>
      )}

      <form
        onSubmit={submit}
        noValidate
        className="tb-surface mt-5 flex flex-col gap-6 p-4 sm:p-7"
      >
        {generalError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {generalError}
          </p>
        )}

        <section aria-labelledby="event-details-heading" className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <h2 id="event-details-heading" className="flex items-center gap-2 border-b border-line pb-3 font-display text-lg font-bold tracking-tight sm:col-span-2">
            <MapPin aria-hidden="true" size={18} className="text-primary" />
            Event details
          </h2>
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

          <div className="sm:col-span-2">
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
        </section>

        <section aria-labelledby="event-schedule-heading" className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <h2 id="event-schedule-heading" className="flex items-center gap-2 border-b border-line pb-3 font-display text-lg font-bold tracking-tight sm:col-span-2">
            <CalendarDays aria-hidden="true" size={18} className="text-primary" />
            Schedule
          </h2>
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
                  {c[0].toUpperCase() + c.slice(1)}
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
              className="tb-field max-[380px]:px-2 max-[380px]:text-sm"
              {...errorProps('date_time', 'event-date-time')}
            />
            {fieldError('date_time', 'event-date-time')}
          </div>
        </section>

        <section aria-labelledby="event-ticketing-heading" className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <h2 id="event-ticketing-heading" className="flex items-center gap-2 border-b border-line pb-3 font-display text-lg font-bold tracking-tight sm:col-span-2">
            <Ticket aria-hidden="true" size={18} className="text-primary" />
            Ticketing
          </h2>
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
        </section>

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-5 sm:gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="tb-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending || inventoryRefreshFailed}
            className="tb-primary disabled:cursor-not-allowed disabled:opacity-50"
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
