import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiErrorMessage, type Booking } from '../api/events'
import { useCancelBooking } from '../hooks/useCancelBooking'
import { useMyBookings } from '../hooks/useMyBookings'
import BookingCard from '../components/BookingCard'
import ConfirmModal from '../components/ConfirmModal'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import Skeleton from '../components/Skeleton'

const PAGE_SIZE = 10

export default function MyBookingsPage() {
  const [page, setPage] = useState(1)
  const [cancelling, setCancelling] = useState<Booking | null>(null)
  const navigate = useNavigate()
  const { data, isLoading, isError, error, refetch } = useMyBookings(page)
  const cancelBooking = useCancelBooking()

  const confirmCancel = () => {
    if (!cancelling) return
    // Guard against double activation while the cancel is in flight.
    if (cancelBooking.isPending) return
    const booking = cancelling
    cancelBooking.mutate(booking, {
      onSuccess: () => setCancelling(null),
    })
  }

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        My bookings
      </h1>
      <p className="mt-1 text-sm text-muted">
        Your tickets, newest first.
      </p>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton />
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-card px-6 py-10">
            <p className="font-display text-xl font-bold">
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
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            title="You have no bookings yet."
            message="You haven't booked any tickets yet. Browse events and grab a seat."
            actionLabel="Browse events"
            onAction={() => navigate('/')}
          />
        ) : (
          <>
            <p className="mb-4 text-sm text-muted" aria-live="polite">
              {data.count} {data.count === 1 ? 'booking' : 'bookings'}
            </p>
            <div className="flex flex-col gap-4">
              {data.results.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  onCancel={setCancelling}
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
        open={cancelling !== null}
        title="Cancel booking"
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        confirmDisabled={cancelBooking.isPending}
        onConfirm={confirmCancel}
        onCancel={() => setCancelling(null)}
      >
        <p>
          {cancelling?.tickets}{' '}
          {cancelling?.tickets === 1 ? 'seat' : 'seats'} will be returned to{' '}
          {cancelling?.event.name}.
        </p>
      </ConfirmModal>
    </main>
  )
}
