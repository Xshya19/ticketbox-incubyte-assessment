import { useState, type FormEvent } from 'react'
import type { EventFilters } from '../api/events'

interface SearchFiltersProps {
  initialFilters?: EventFilters
  onSearch: (filters: EventFilters) => void
  onClear: () => void
}

const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'other']

const inputClass =
  'min-h-11 w-full rounded-lg border border-control-edge bg-card px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/**
 * Search + filter bar. All fields are controlled and filters apply on
 * "Search" submit — never on every keystroke.
 */
export default function SearchFilters({
  initialFilters = {},
  onSearch,
  onClear,
}: SearchFiltersProps) {
  const [q, setQ] = useState(initialFilters.q ?? '')
  const [category, setCategory] = useState(initialFilters.category ?? '')
  const [venue, setVenue] = useState(initialFilters.venue ?? '')
  const [dateFrom, setDateFrom] = useState(initialFilters.date_from ?? '')
  const [dateTo, setDateTo] = useState(initialFilters.date_to ?? '')
  const [minPrice, setMinPrice] = useState(initialFilters.min_price ?? '')
  const [maxPrice, setMaxPrice] = useState(initialFilters.max_price ?? '')
  const [error, setError] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError('Date from must be on or before date to.')
      return
    }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
      setError('Min price must be less than or equal to max price.')
      return
    }
    if ([minPrice, maxPrice].some((price) => price !== '' && Number(price) < 0)) {
      setError('Prices must be 0 or more.')
      return
    }
    setError('')
    const filters: EventFilters = {}
    if (q.trim()) filters.q = q.trim()
    if (category) filters.category = category
    if (venue.trim()) filters.venue = venue.trim()
    if (dateFrom) filters.date_from = dateFrom
    if (dateTo) filters.date_to = dateTo
    if (minPrice) filters.min_price = minPrice
    if (maxPrice) filters.max_price = maxPrice
    onSearch(filters)
  }

  const handleClear = () => {
    setQ('')
    setCategory('')
    setVenue('')
    setDateFrom('')
    setDateTo('')
    setMinPrice('')
    setMaxPrice('')
    setError('')
    onClear()
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="mb-4">
        <h2 className="font-display text-xl font-bold tracking-tight">
          Find an event
        </h2>
        <p className="mt-1 text-sm text-muted">
          Narrow the lineup by name, venue, date, or ticket price.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="search-q" className="mb-1 block text-sm font-medium">
            Search events
          </label>
          <input
            id="search-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Event name"
            className={inputClass}
          />
        </div>
        <div>
          <label
            htmlFor="search-category"
            className="mb-1 block text-sm font-medium"
          >
            Category
          </label>
          <select
            id="search-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor="search-venue"
            className="mb-1 block text-sm font-medium"
          >
            Venue
          </label>
          <input
            id="search-venue"
            type="text"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Venue"
            className={inputClass}
          />
        </div>
        <div>
          <label
            htmlFor="search-from"
            className="mb-1 block text-sm font-medium"
          >
            From date
          </label>
          <input
            id="search-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="search-to" className="mb-1 block text-sm font-medium">
            To date
          </label>
          <input
            id="search-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="search-min-price"
              className="mb-1 block text-sm font-medium"
            >
              Min price
            </label>
            <input
              id="search-min-price"
              type="number"
              min={0}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="₹"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="search-max-price"
              className="mb-1 block text-sm font-medium"
            >
              Max price
            </label>
            <input
              id="search-max-price"
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="₹"
              className={inputClass}
            />
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Search
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="min-h-11 rounded-lg border border-line bg-card px-5 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Clear filters
        </button>
      </div>
    </form>
  )
}
