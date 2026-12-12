import { useMemo, useRef } from 'react'
import { X } from 'lucide-react'
import { useEvents } from '../hooks/useEvents'
import { useSearch } from '../hooks/useSearch'
import type { EventFilters } from '../api/events'
import EventCard from '../components/EventCard'
import EventHighlights from '../components/EventHighlights'
import EmptyState from '../components/EmptyState'
import Pagination from '../components/Pagination'
import SearchFilters from '../components/SearchFilters'
import Skeleton from '../components/Skeleton'
import { formatINR } from '../utils/format'

const PAGE_SIZE = 10

const MONTH_FORMAT = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
})

const FILTER_DATE_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const FILTER_LABELS: Record<keyof EventFilters, (value: string) => string> = {
  q: (value) => `Search “${value}”`,
  category: (value) => `Category ${value[0].toUpperCase() + value.slice(1)}`,
  venue: (value) => `At ${value}`,
  date_from: (value) => `From ${FILTER_DATE_FORMAT.format(new Date(value))}`,
  date_to: (value) => `Until ${FILTER_DATE_FORMAT.format(new Date(value))}`,
  min_price: (value) => `At least ${formatINR(value)}`,
  max_price: (value) => `Up to ${formatINR(value)}`,
}
const FILTER_KEYS = Object.keys(FILTER_LABELS) as (keyof EventFilters)[]

export default function DashboardPage() {
  const results = useRef<HTMLElement>(null)
  const { appliedFilters, page, filterKey, applyFilters, clearFilters, setPage } =
    useSearch()
  const { data, isLoading, isError, refetch } = useEvents(appliedFilters, page)
  const activeFilters = FILTER_KEYS.flatMap((key) => {
    const value = appliedFilters[key]
    return value ? [{ key, label: FILTER_LABELS[key](value) }] : []
  })
  const searching = activeFilters.length > 0

  const handleSearch = (filters: EventFilters) => {
    applyFilters(filters)
    results.current?.focus({ preventScroll: true })
  }

  const removeFilter = (key: keyof EventFilters) => {
    const nextFilters = { ...appliedFilters }
    delete nextFilters[key]
    handleSearch(nextFilters)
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

  const changePage = (next: number) => {
    setPage(next)
    results.current?.focus({ preventScroll: true })
    // Wait for React to remove the previous page's spotlight and results.
    window.requestAnimationFrame(() => results.current?.scrollIntoView?.({ block: 'start' }))
  }

  // "Clear all"/empty-state actions unmount the button that had focus;
  // move focus to the results region instead of stranding it on <body>.
  const handleClearWithFocus = () => {
    clearFilters()
    results.current?.focus({ preventScroll: true })
  }

  return (
    <main className="tb-page">
      <h1 className="sr-only">Events</h1>
      {!searching && page === 1 && (
        isLoading ? <div aria-hidden="true" className="tb-spotlight motion-safe:animate-pulse" />
          : data && <EventHighlights events={data.results} />
      )}

      <div id="event-search" className="scroll-mt-5">
        <SearchFilters
          key={filterKey}
          initialFilters={appliedFilters}
          onSearch={handleSearch}
          onClear={handleClearWithFocus}
        />
      </div>

      <section
        ref={results}
        tabIndex={-1}
        aria-label="Event results"
        className="mt-6 scroll-mt-6 focus:outline-none sm:mt-8"
      >
        {searching && (
          <div role="group" aria-label="Applied filters" className="mb-4 flex flex-wrap items-center gap-2">
            {activeFilters.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-label={`Remove ${label}`}
                onClick={() => removeFilter(key)}
                className="tb-secondary max-w-full gap-2 rounded-full bg-panel px-3 text-left text-xs"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
                <X size={14} className="shrink-0" aria-hidden="true" focusable="false" />
              </button>
            ))}
            {data?.count !== 0 && (
              <button
                type="button"
                onClick={handleClearWithFocus}
                className="tb-secondary border-transparent bg-transparent"
              >
                Clear all
              </button>
            )}
          </div>
        )}
        {isLoading ? (
          <Skeleton variant="tickets" count={4} label="Loading events" />
        ) : isError ? (
          <div className="tb-surface flex flex-col items-start gap-3 px-5 py-8">
            <p role="alert" className="font-display text-xl font-bold">
              Couldn&apos;t load events.
            </p>
            <p className="text-sm text-muted">
              Something went wrong while loading events. Please try again.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="tb-primary"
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
            onAction={() => changePage(1)}
          />
        ) : data.results.length === 0 ? (
          searching ? (
            <EmptyState
              title="No events match your search"
              message="Remove an applied filter to broaden your search."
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
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="font-display text-[1.55rem] font-extrabold leading-tight tracking-tight max-[360px]:text-[1.35rem] sm:text-[2rem]">
                {searching ? 'Events that match' : 'Upcoming events'}
              </h2>
              <p className="text-sm font-medium text-muted tabular-nums" aria-live="polite">
                {data.count} {data.count === 1 ? 'event' : 'events'}
              </p>
            </div>
            <div
              data-testid="event-grid"
              key={`${filterKey}-${page}`}
              className="reveal-in"
            >
              {monthGroups.map((group) => (
                <section key={group.key} aria-label={group.label} className="mt-7 first:mt-0">
                  <div className="mb-3 flex items-center gap-4 after:h-px after:flex-1 after:bg-line">
                    <h3 className="font-display text-base font-bold tracking-tight text-muted">
                      {group.label}
                    </h3>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2 sm:gap-4">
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
                onPageChange={changePage}
              />
            </div>
          </>
        )}
      </section>
    </main>
  )
}
