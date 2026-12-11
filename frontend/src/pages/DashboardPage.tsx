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
  const { appliedFilters, page, filterKey, applyFilters, clearFilters, setPage } =
    useSearch()
  const { data, isLoading, isError, refetch } = useEvents(appliedFilters, page)
  const searching = hasActiveFilters(appliedFilters)
  const activeFilterLabels = [
    appliedFilters.q ? `“${appliedFilters.q}”` : null,
    appliedFilters.category
      ? appliedFilters.category[0].toUpperCase() +
        appliedFilters.category.slice(1)
      : null,
    appliedFilters.venue ? `Venue: ${appliedFilters.venue}` : null,
    appliedFilters.date_from ? `From ${appliedFilters.date_from}` : null,
    appliedFilters.date_to ? `Until ${appliedFilters.date_to}` : null,
    appliedFilters.min_price ? `Min ₹${appliedFilters.min_price}` : null,
    appliedFilters.max_price ? `Max ₹${appliedFilters.max_price}` : null,
  ].filter((label): label is string => Boolean(label))

  const handleSearch = (filters: Parameters<typeof applyFilters>[0]) => {
    applyFilters(filters)
  }
  const handleClear = () => {
    clearFilters()
  }

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
      <section
        role="region"
        aria-label="Event discovery"
        className="relative isolate overflow-hidden rounded-2xl bg-ink"
      >
        <img
          src="/theater.webp"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          width={1440}
          height={720}
          className="absolute inset-0 z-0 h-full w-full object-cover object-[64%_48%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 bg-gradient-to-r from-ink/95 via-ink/75 to-ink/15"
        />
        <div className="relative z-20 flex min-h-[310px] max-w-2xl flex-col items-start justify-center px-6 py-10 sm:min-h-[350px] sm:px-10 md:px-12">
          <h1 className="max-w-xl font-display text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
            Find your next great night out.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-white/85 sm:text-lg">
            Browse concerts, theatre and sports near you.
          </p>
          <a
            href="#event-search"
            className="mt-7 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
          >
            Browse events
          </a>
        </div>
      </section>

      <div id="event-search" className="mt-6 scroll-mt-4">
        <SearchFilters
          key={filterKey}
          initialFilters={appliedFilters}
          onSearch={handleSearch}
          onClear={handleClear}
        />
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
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          </div>
        ) : !data ? (
          <EmptyState
            title="No events yet"
            message="There are no upcoming events right now. Check back soon."
          />
        ) : data.results.length === 0 && data.count > 0 ? (
          <EmptyState
            title="No events on this page"
            message="The event list changed while you were browsing. Return to the first page to see what is available."
            actionLabel="Show first page"
            onAction={() => setPage(1)}
          />
        ) : data.results.length === 0 ? (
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
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {searching ? 'Events that match' : 'Upcoming events'}
                </h2>
                <p className="mt-1 text-sm text-muted" aria-live="polite">
                  {data.count} {data.count === 1 ? 'event' : 'events'}
                </p>
              </div>
              {searching && (
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  <span className="sr-only">Active filters</span>
                  {activeFilterLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted"
                    >
                      {label}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handleClear}
                    className="min-h-11 rounded-lg px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>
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
