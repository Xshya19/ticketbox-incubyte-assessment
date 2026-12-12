import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, ScanLine, Trash2 } from 'lucide-react'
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
      queryClient.removeQueries({ queryKey: ['event', event.id], exact: true })
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'me'] })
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
  const seatsTaken = events.reduce(
    (sum, event) => sum + (event.total_seats - event.seats_available),
    0,
  )

  return (
    <main className="tb-page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Admin
          </h1>
          <p className="mt-2 text-sm text-muted">Manage events and ticket inventory.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/tickets/verify" className="tb-secondary">
            <ScanLine aria-hidden="true" className="size-4" />
            Verify a ticket
          </Link>
          <Link to="/admin/events/new" className="tb-primary">
            <Plus aria-hidden="true" className="size-4 stroke-[1.8]" />
            Add event
          </Link>
        </div>
      </div>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton variant="rows" count={5} label="Loading events" />
        ) : isError ? (
          <div className="tb-surface flex flex-col items-start gap-3 px-6 py-10">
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
              className="tb-primary"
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
              className="mb-5 grid grid-cols-3 gap-2 border-y border-line py-3 tabular-nums sm:gap-0"
              aria-live="polite"
            >
              <p className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-baseline sm:gap-2 sm:border-r sm:border-line sm:py-1 sm:text-sm">
                <span className="font-display text-xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-2xl text-ink">
                  {totalEvents}
                </span>{' '}
                <span className="text-muted">
                  total {totalEvents === 1 ? 'event' : 'events'}
                </span>
              </p>
              <p className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-baseline sm:gap-2 sm:border-r sm:border-line sm:px-3 sm:py-1 sm:text-sm">
                <span className="font-display text-xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-2xl text-ink">
                  {upcomingEvents}
                </span>{' '}
                <span className="text-muted">upcoming on this page</span>
              </p>
              <p className="flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:items-baseline sm:gap-2 sm:py-1 sm:pl-3 sm:text-sm">
                <span className="font-display text-xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-2xl text-primary">
                  {seatsTaken}
                </span>{' '}
                <span className="text-muted">seats taken on this page</span>
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-2 lg:hidden">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="tb-surface p-4 sm:p-5"
                >
                  <p
                    translate="no"
                    className="text-xs font-medium text-muted [overflow-wrap:anywhere]"
                  >
                    {event.code}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-semibold leading-snug tracking-[-0.02em] [overflow-wrap:anywhere]">
                    {event.name}
                  </h2>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm tabular-nums [overflow-wrap:anywhere]">
                    <div className="col-span-full">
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
                      <dd className={`mt-0.5 ${event.seats_available === 0 ? 'font-semibold text-danger' : ''}`}>
                        <span>{event.seats_available}/{event.total_seats}</span>
                        {event.seats_available === 0 && (
                          <span className="ml-2 inline-flex rounded-sm bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-danger">
                            Sold out
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 space-y-2 border-t border-line pt-3">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/admin/events/${event.id}/edit`}
                        className="tb-secondary inline-flex gap-2 px-3"
                      >
                        <Pencil aria-hidden="true" className="size-4 stroke-[1.7]" />
                        Edit
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleting(event)}
                        className="tb-danger inline-flex gap-2 px-3"
                      >
                        <Trash2 aria-hidden="true" className="size-4 stroke-[1.7]" />
                        Delete
                      </button>
                    </div>
                    <AddSeatsControl event={event} idSuffix="mobile" />
                  </div>
                </article>
              ))}
            </div>

            <div className="tb-surface hidden overflow-hidden lg:block">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="border-b border-line bg-panel text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Event</th>
                    <th scope="col" className="w-[18%] px-3 py-3 font-semibold">Date</th>
                    <th scope="col" className="w-[10%] px-3 py-3 font-semibold">Price</th>
                    <th scope="col" className="w-[13%] px-3 py-3 font-semibold">Seats left</th>
                    <th scope="col" className="w-[14rem] px-3 py-3 font-semibold">Inventory</th>
                    <th scope="col" className="w-28 px-3 py-3 text-center font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {events.map((event) => (
                    <tr key={event.id} className="hover:bg-paper/70">
                      <td className="px-5 py-4 [overflow-wrap:anywhere]">
                        <span className="block font-display text-base font-bold leading-snug tracking-tight">
                          {event.name}
                        </span>
                        <span translate="no" className="mt-1 block text-xs font-medium text-muted">
                          {event.code}
                        </span>
                      </td>
                      <td className="px-3 py-4 text-muted">
                        <time dateTime={event.date_time} className="text-pretty">{formatEventDate(event.date_time)}</time>
                      </td>
                      <td className="px-3 py-4 tabular-nums [overflow-wrap:anywhere]">
                        {formatINR(event.ticket_price)}
                      </td>
                      <td className="px-3 py-4 tabular-nums [overflow-wrap:anywhere]">
                        <span className={event.seats_available === 0 ? 'font-semibold text-danger' : undefined}>
                          {event.seats_available}/{event.total_seats}
                        </span>
                        {event.seats_available === 0 && (
                          <span className="mt-1 block text-xs font-semibold text-danger">Sold out</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <AddSeatsControl event={event} idSuffix="table" />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end">
                          <Link
                            to={`/admin/events/${event.id}/edit`}
                            title="Edit"
                            className="tb-secondary size-11 border-transparent bg-transparent p-0"
                          >
                            <Pencil aria-hidden="true" className="size-[17px] stroke-[1.75]" />
                            <span className="sr-only">Edit</span>
                          </Link>
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => setDeleting(event)}
                            className="tb-danger size-11 border-transparent bg-transparent p-0"
                          >
                            <Trash2 aria-hidden="true" className="size-[17px] stroke-[1.75]" />
                            <span className="sr-only">Delete</span>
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
