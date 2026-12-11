import { useEffect, useMemo, useRef, useState } from 'react'
import { useEvents } from '../hooks/useEvents'
import { useSearch } from '../hooks/useSearch'
import { hasActiveFilters } from '../api/events'
import EventCard from '../components/EventCard'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import SearchFilters from '../components/SearchFilters'
import Skeleton from '../components/Skeleton'

const PAGE_SIZE = 10

const MONTH_FORMAT = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
})

export default function DashboardPage() {
  const results = useRef<HTMLElement>(null)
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
    results.current?.focus({ preventScroll: true })
  }
  // Month groups sorted chronologically (unknown dates last), events
  // sorted within each group — never trust response order alone.
  const monthGroups = useMemo(() => {
    if (!data) return []
    type Group = {
      key: string
      sortKey: number
      label: string
      events: typeof data.results
    }
    const byKey = new Map<string, Group>()
    for (const event of data.results) {
      const time = Date.parse(event.date_time)
      const valid = !Number.isNaN(time)
      const date = valid ? new Date(time) : null
      const key = date ? `${date.getFullYear()}-${date.getMonth()}` : 'unknown'
      const existing = byKey.get(key)
      const group: Group = existing ?? {
        key,
        sortKey: date ? date.getFullYear() * 12 + date.getMonth() : Infinity,
        label: date ? MONTH_FORMAT.format(date) : 'Date to be announced',
        events: [],
      }
      group.events.push(event)
      byKey.set(key, group)
    }
    return [...byKey.values()]
      .sort((a, b) => a.sortKey - b.sortKey)
      .map((group) => ({
        ...group,
        events: [...group.events].sort(
          (a, b) => Date.parse(a.date_time) - Date.parse(b.date_time),
        ),
      }))
  }, [data])

  // Cross-blur reveal only on the skeleton→content swap, never on every
  // pagination/filter change (motion restraint for routine actions).
  const [justLoaded, setJustLoaded] = useState(false)
  const wasLoadingRef = useRef(isLoading)
  useEffect(() => {
    const wasLoading = wasLoadingRef.current
    wasLoadingRef.current = isLoading
    if (wasLoading && !isLoading) {
      setJustLoaded(true)
      const timer = window.setTimeout(() => setJustLoaded(false), 450)
      return () => window.clearTimeout(timer)
    }
  }, [isLoading])

  const handleClear = () => {
    clearFilters()
  }
  // "Clear all"/empty-state actions unmount the button that had focus;
  // move focus to the results region instead of stranding it on <body>.
  const handleClearWithFocus = () => {
    clearFilters()
    results.current?.focus({ preventScroll: true })
  }

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-4 py-5 font-sans text-ink sm:px-6 sm:py-8">
      <section
        role="region"
        aria-label="Event discovery"
        className="grid border-b-4 border-ink lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="flex flex-col items-start justify-center py-8 pr-0 sm:py-10 lg:pr-10">
          <h1 className="max-w-xl text-balance font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.035em] text-ink sm:text-6xl">
            Find your next great night out.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-ink/70 sm:text-lg">
            Browse concerts, theatre and sports events.
          </p>
          <a
            href="#event-search"
            className="mt-6 inline-flex min-h-11 items-center justify-center bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]"
          >
            Find events
          </a>
        </div>
        {/* CSS background gated at lg (see .hero-plate): phones never
            download an image that layout would hide, and there is no
            broken-image state at any width. */}
        <div aria-hidden="true" className="hero-plate relative hidden min-h-[220px] lg:block">
          <div className="absolute inset-0 bg-ink/20" />
        </div>
      </section>

      <div id="event-search" className="mt-4 scroll-mt-4 sm:mt-6">
        <SearchFilters
          key={filterKey}
          initialFilters={appliedFilters}
          onSearch={handleSearch}
          onClear={handleClear}
        />
      </div>

      <section
        ref={results}
        tabIndex={-1}
        aria-label="Event results"
        className="mt-6 focus:outline-none"
      >
        {isLoading ? (
          <Skeleton variant="rows" count={6} label="Loading events" />
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 border border-line bg-card px-6 py-10">
            <p role="alert" className="font-display text-xl font-bold">
              Couldn&apos;t load events.
            </p>
            <p className="text-sm text-muted">
              Something went wrong while loading events. Please try again.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
              onAction={handleClearWithFocus}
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
                <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em]">
                  {searching ? 'Events that match' : 'Upcoming events'}
                </h2>
                <p className="mt-1 text-sm text-muted tabular-nums" aria-live="polite">
                  {data.count} {data.count === 1 ? 'event' : 'events'}
                </p>
              </div>
              {searching && (
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  <span className="sr-only">Active filters</span>
                  {activeFilterLabels.map((label) => (
                    <span
                      key={label}
                      className="border border-control-edge bg-card px-3 py-1 text-xs font-medium text-muted [overflow-wrap:anywhere]"
                    >
                      {label}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handleClearWithFocus}
                    className="min-h-11 px-3 text-sm font-semibold text-primary-hover underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>
            <div
              data-testid="event-grid"
              key={`${filterKey}-${page}`}
              className={justLoaded ? 'reveal-in' : undefined}
            >
              {monthGroups.map((group) => (
                <section key={group.key} aria-label={group.label} className="mt-8 first:mt-0">
                  <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-3">
                    <h3 className="font-display text-lg font-bold tracking-[-0.01em]">
                      {group.label}
                    </h3>
                    <span className="text-xs font-semibold text-muted tabular-nums">
                      {group.events.length} on this page
                    </span>
                  </div>
                  <div>
                    {group.events.map((event) => (
                      <EventCard key={event.id} event={event} />
                    ))}
                  </div>
                </section>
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
      </section>
    </main>
  )
}
