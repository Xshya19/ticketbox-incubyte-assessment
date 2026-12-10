import { useState } from 'react'
import { useEvents } from '../hooks/useEvents'
import { useSearch } from '../hooks/useSearch'
import { hasActiveFilters } from '../api/events'
import EventCard from '../components/EventCard'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import SearchFilters from '../components/SearchFilters'
import Skeleton from '../components/Skeleton'

const PAGE_SIZE = 10

export default function DashboardPage() {
  const [page, setPage] = useState(1)
  const { appliedFilters, applyFilters, clearFilters } = useSearch()
  const { data, isLoading, isError, refetch } = useEvents(appliedFilters, page)
  const searching = hasActiveFilters(appliedFilters)

  const handleSearch = (filters: Parameters<typeof applyFilters>[0]) => {
    setPage(1)
    applyFilters(filters)
  }
  const handleClear = () => {
    setPage(1)
    clearFilters()
  }

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        TicketBox
      </h1>
      <p className="mt-1 text-sm text-muted">
        Find something worth going to.
      </p>

      <div className="mt-6">
        <SearchFilters onSearch={handleSearch} onClear={handleClear} />
      </div>

      <div className="mt-6">
        {isLoading ? (
          <Skeleton />
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-card px-6 py-10">
            <p className="font-display text-xl font-bold">
              Couldn&apos;t load events.
            </p>
            <p className="text-sm text-muted">
              Something went wrong while loading events. Please try again.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          </div>
        ) : !data || data.results.length === 0 ? (
          searching ? (
            <EmptyState
              title="No events match your search"
              message="No events match your search. Try widening the dates or clearing the price filter."
              actionLabel="Clear filters"
              onAction={handleClear}
            />
          ) : (
            <EmptyState
              title="No events yet"
              message="There are no upcoming events right now. Check back soon."
            />
          )
        ) : (
          <>
            <p className="mb-4 text-sm text-muted" aria-live="polite">
              {data.count} {data.count === 1 ? 'event' : 'events'}
            </p>
            <div
              data-testid="event-grid"
              className="grid grid-cols-1 gap-6 md:grid-cols-2 wide:grid-cols-3"
            >
              {data.results.map((event) => (
                <EventCard key={event.id} event={event} />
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
    </main>
  )
}
