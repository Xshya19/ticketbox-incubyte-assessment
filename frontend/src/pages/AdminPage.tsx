import { useEffect, useState } from 'react'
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
import Pagination from '../components/Pagination'
import Skeleton from '../components/Skeleton'
import { formatEventDate, formatINR } from '../utils/format'

const ADMIN_PAGE_SIZE = 10

export default function AdminPage() {
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState<EventItem | null>(null)
  const [page, setPage] = useState(1)

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['events', 'admin', page],
    queryFn: () => listEvents(page, ADMIN_PAGE_SIZE),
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
  const totalEvents = data?.count ?? 0
  const totalPages = Math.ceil(totalEvents / ADMIN_PAGE_SIZE)

  // A deletion can leave the current page beyond the new last page. Move
  // back to the last valid page so the admin never gets stuck on an empty one.
  useEffect(() => {
    if (totalPages > 0 && page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  // These metrics can only be derived from the current API page. Their labels
  // make that scope clear; totalEvents comes from the API's full result count.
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
          className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Add event
        </Link>
      </div>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton variant="rows" count={5} label="Loading events" />
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 border border-line bg-card px-6 py-10">
            <p role="alert" className="font-display text-xl font-bold">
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
              className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          </div>
        ) : totalEvents === 0 ? (
          <EmptyState
            title="No events yet."
            message="There are no events yet. Create the first one."
            actionLabel="Add event"
            onAction={() => navigate('/admin/events/new')}
          />
        ) : events.length === 0 ? (
          // Page beyond the end (e.g. just deleted its last row): the
          // clamp effect above moves to the last valid page within a
          // frame; show row placeholders, not an endless grid.
          <Skeleton variant="rows" count={3} label="Loading events" />
        ) : (
          <>
            <div
              className="mb-5 grid grid-cols-1 gap-3 tabular-nums sm:grid-cols-3"
              aria-live="polite"
            >
              <p className="border border-line bg-card px-4 py-3 text-sm shadow-sm">
                <span className="font-display text-2xl font-bold text-ink">
                  {totalEvents}
                </span>{' '}
                <span className="text-muted">
                  total {totalEvents === 1 ? 'event' : 'events'}
                </span>
              </p>
              <p className="border border-line bg-card px-4 py-3 text-sm shadow-sm">
                <span className="font-display text-2xl font-bold text-ink">
                  {upcomingEvents}
                </span>{' '}
                <span className="text-muted">upcoming on this page</span>
              </p>
              <p className="border border-line bg-card px-4 py-3 text-sm shadow-sm">
                <span className="font-display text-2xl font-bold text-primary">
                  {ticketsSold}
                </span>{' '}
                <span className="text-muted">tickets sold on this page</span>
              </p>
            </div>

            <div className="space-y-3 lg:hidden">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="border border-line bg-card p-4 shadow-sm"
                >
                  <p
                    translate="no"
                    className="font-mono text-xs font-medium tracking-wide text-muted"
                  >
                    {event.code}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold leading-snug [overflow-wrap:anywhere]">
                    {event.name}
                  </h2>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm tabular-nums">
                    <div>
                      <dt className="text-xs font-medium text-muted">
                        Date
                      </dt>
                      <dd className="mt-0.5">{formatEventDate(event.date_time)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-muted">
                        Price
                      </dt>
                      <dd className="mt-0.5">{formatINR(event.ticket_price)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-muted">
                        Seats left
                      </dt>
                      <dd className="mt-0.5">
                        {event.seats_available}/{event.total_seats}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <Link
                      to={`/admin/events/${event.id}/edit`}
                      className="inline-flex min-h-11 items-center border border-control-edge bg-transparent px-3 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      Edit
                    </Link>
                    <AddSeatsControl event={event} idSuffix="mobile" />
                    <button
                      type="button"
                      onClick={() => setDeleting(event)}
                      className="inline-flex min-h-11 items-center border border-danger/40 bg-transparent px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto border border-line bg-card shadow-sm lg:block">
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
                      <td translate="no" className="px-4 py-3 font-mono text-xs font-medium">
                        {event.code}
                      </td>
                      <td className="px-4 py-3 [overflow-wrap:anywhere]">{event.name}</td>
                      <td className="px-4 py-3 text-muted">
                        {formatEventDate(event.date_time)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatINR(event.ticket_price)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {event.seats_available}/{event.total_seats}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/admin/events/${event.id}/edit`}
                            className="inline-flex min-h-11 items-center border border-control-edge bg-transparent px-3 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            Edit
                          </Link>
                          <AddSeatsControl event={event} idSuffix="table" />
                          <button
                            type="button"
                            onClick={() => setDeleting(event)}
                            className="inline-flex min-h-11 items-center border border-danger/40 bg-transparent px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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

      {!isLoading && !isError && totalPages > 1 && (
        <div className="mt-6">
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        </div>
      )}

      <ConfirmModal
        open={deleting !== null}
        destructive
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
        <p className="[overflow-wrap:anywhere]">
          Are you sure you want to delete this event, {deleting?.name}? This
          cannot be undone.
        </p>
      </ConfirmModal>
    </main>
  )
}
