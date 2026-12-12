import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { getApiErrorMessage } from '../api/events'
import { useCancelBooking } from '../hooks/useCancelBooking'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import { useMyBookings } from '../hooks/useMyBookings'
import BookingCard from '../components/BookingCard'
import ConfirmModal from '../components/ConfirmModal'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import Skeleton from '../components/Skeleton'

const PAGE_SIZE = 10

export default function MyBookingsPage() {
  const [page, setPage] = useState(1)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data, isLoading, isError, error, refetch } = useMyBookings(
    user?.id ?? null,
    page,
  )
  const cancelBooking = useCancelBooking()
  const cancelling = data?.results.find((booking) => booking.id === cancellingId)
  const started = useEventStarted(cancelling?.event.date_time)
  const canCancel =
    cancelling?.can_cancel === true && cancelling.status === 'confirmed' && !started

  useEffect(() => {
    if (!canCancel) setCancellingId(null)
  }, [canCancel])

  const confirmCancel = () => {
    if (!cancelling || !canCancel || eventHasStarted(cancelling.event.date_time)) {
      return
    }
    // Guard against double activation while the cancel is in flight.
    if (cancelBooking.isPending) return
    cancelBooking.mutate(cancelling, {
      onSuccess: () => setCancellingId(null),
    })
  }

  return (
    <main className="tb-page">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          My bookings
        </h1>
        {data && data.count > 0 && (
          <p className="text-sm font-medium text-muted tabular-nums" aria-live="polite">
            {data.count} {data.count === 1 ? 'booking' : 'bookings'}
          </p>
        )}
      </header>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton variant="rows" count={4} label="Loading bookings" />
        ) : isError ? (
          <div className="tb-surface flex flex-col items-start gap-3 px-6 py-10">
            <p role="alert" className="font-display text-xl font-bold">
              Couldn&apos;t load your bookings.
            </p>
            {error && (
              <p className="text-sm text-muted">
                {getApiErrorMessage(error)}
              </p>
            )}
            <button
              type="button"
              onClick={() => void refetch()}
              className="tb-primary mt-1"
            >
              Retry
            </button>
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            title="You have no bookings yet."
            message="Your tickets and QR codes will appear here after you book."
            actionLabel="Browse events"
            onAction={() => navigate('/')}
          />
        ) : (
          <>
            <div className="flex flex-col gap-4">
              {data.results.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  onCancel={(selection) => setCancellingId(selection.id)}
                />
              ))}
            </div>
            <div className="mt-6 flex justify-center">
              <Pagination
                page={page}
                totalPages={Math.max(1, Math.ceil(data.count / PAGE_SIZE))}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={canCancel}
        destructive
        title="Cancel booking"
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        confirmDisabled={cancelBooking.isPending || !canCancel}
        onConfirm={confirmCancel}
        onCancel={() => setCancellingId(null)}
      >
        <p className="[overflow-wrap:anywhere]">
          {cancelling?.tickets}{' '}
          {cancelling?.tickets === 1 ? 'seat' : 'seats'} will be returned to{' '}
          {cancelling?.event.name}.
        </p>
      </ConfirmModal>
    </main>
  )
}
