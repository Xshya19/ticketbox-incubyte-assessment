import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteEvent,
  getApiErrorMessage,
  listEvents,
  type EventItem,
} from '../api/events'
import { useToast } from '../hooks/useToast'
import AddSeatsControl from '../components/AddSeatsControl'
import ConfirmModal from '../components/ConfirmModal'
import EmptyState from '../components/EmptyState'
import Skeleton from '../components/Skeleton'
import { formatEventDate, formatINR } from '../utils/format'

// The backend caps page_size at 50, so the admin table fetches one page of
// up to 50 events and the counts row below is computed from that page.
const ADMIN_PAGE_SIZE = 50

export default function AdminPage() {
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState<EventItem | null>(null)

  // The key is distinct from the dashboard's ['events', filters, page]:
  // this fetch asks for page_size 50 and must not share the dashboard's
  // 10-per-page cache entry (same key would serve the dashboard page).
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['events', 'admin'],
    queryFn: () => listEvents(1, ADMIN_PAGE_SIZE),
    staleTime: 30_000,
  })

  const deleteMutation = useMutation<void, Error, EventItem>({
    mutationFn: (event) => deleteEvent(event.id),
    onSuccess: (_data, event) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      setDeleting(null)
      showToast(`Deleted event ${event.name}`)
    },
    onError: (err) => {
      // Close the modal: the toast below carries the verdict, and a
      // retry cannot succeed while the bookings still exist. The API
      // message is shown verbatim (e.g. the confirmed-bookings block),
      // so the admin sees exactly why the delete was refused.
      setDeleting(null)
      showToast(getApiErrorMessage(err), 'error')
    },
  })

  const events = data?.results ?? []
  // Counts are computed client-side from the fetched events list.
  // Tickets sold = Σ(total_seats − seats_available): seats currently held.
  const totalEvents = events.length
  const upcomingEvents = events.filter(
    (event) => new Date(event.date_time) > new Date(),
  ).length
  const ticketsSold = events.reduce(
    (sum, event) => sum + (event.total_seats - event.seats_available),
    0,
  )

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            Admin
          </h1>
          <p className="mt-1 text-sm text-muted">Manage events.</p>
        </div>
        <Link
          to="/admin/events/new"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Add event
        </Link>
      </div>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton />
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-card px-6 py-10">
            <p className="font-display text-xl font-bold">
              Couldn&apos;t load events.
            </p>
            {error && (
              <p className="text-sm text-muted">
                {getApiErrorMessage(error)}
              </p>
            )}
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          </div>
        ) : events.length === 0 ? (
          <EmptyState
            title="No events yet."
            message="There are no events yet. Create the first one."
            actionLabel="Add event"
            onAction={() => navigate('/admin/events/new')}
          />
        ) : (
          <>
            <div
              className="mb-4 flex flex-wrap gap-6 text-sm"
              aria-live="polite"
            >
              <p>
                <span className="font-display text-lg font-bold">
                  {totalEvents}
                </span>{' '}
                <span className="text-muted">
                  {totalEvents === 1 ? 'event' : 'events'}
                </span>
              </p>
              <p>
                <span className="font-display text-lg font-bold">
                  {upcomingEvents}
                </span>{' '}
                <span className="text-muted">upcoming</span>
              </p>
              <p>
                <span className="font-display text-lg font-bold">
                  {ticketsSold}
                </span>{' '}
                <span className="text-muted">tickets sold</span>
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-line bg-card">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th scope="col" className="px-4 py-3 font-medium">
                      Code
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Name
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Price
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Seats
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr
                      key={event.id}
                      className="border-b border-line last:border-b-0"
                    >
                      <td className="px-4 py-3 font-medium">{event.code}</td>
                      <td className="px-4 py-3">{event.name}</td>
                      <td className="px-4 py-3 text-muted">
                        {formatEventDate(event.date_time)}
                      </td>
                      <td className="px-4 py-3">
                        {formatINR(event.ticket_price)}
                      </td>
                      <td className="px-4 py-3">
                        {event.seats_available}/{event.total_seats}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/admin/events/${event.id}/edit`}
                            className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            Edit
                          </Link>
                          <AddSeatsControl event={event} />
                          <button
                            type="button"
                            onClick={() => setDeleting(event)}
                            className="rounded-lg border border-danger/40 bg-card px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={deleting !== null}
        title="Delete event"
        confirmLabel="Delete event"
        cancelLabel="Keep event"
        confirmDisabled={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleting || deleteMutation.isPending) return
          deleteMutation.mutate(deleting)
        }}
        onCancel={() => setDeleting(null)}
      >
        <p>
          Are you sure you want to delete this event, {deleting?.name}? This
          cannot be undone.
        </p>
      </ConfirmModal>
    </main>
  )
}
