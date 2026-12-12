import { useEffect, useState, type FormEvent } from 'react'
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react'
import type { EventFilters } from '../api/events'
import { validPrice } from '../hooks/useSearch'

interface SearchFiltersProps {
  initialFilters?: EventFilters
  onSearch: (filters: EventFilters) => void
  onClear: () => void
}

const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'other']

const inputClass = 'tb-field'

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
  // Per-field messages, paired with each input via aria-invalid /
  // aria-describedby; focus moves to the first invalid field on submit.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [focusFieldId, setFocusFieldId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterCount = [category, venue.trim(), dateFrom, dateTo, minPrice, maxPrice]
    .filter(Boolean).length

  useEffect(() => {
    if (!focusFieldId) return
    document.getElementById(focusFieldId)?.focus()
    setFocusFieldId(null)
  }, [focusFieldId, fieldErrors])

  const failValidation = (
    message: string,
    fields: Record<string, string>,
    focusId: string,
  ) => {
    setError(message)
    setFieldErrors(fields)
    setFiltersOpen(true)
    setFocusFieldId(focusId)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (dateFrom && dateTo && dateFrom > dateTo) {
      const message = 'Date from must be on or before date to.'
      failValidation(
        message,
        { dateFrom: message, dateTo: message },
        'search-from',
      )
      return
    }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
      const message = 'Min price must be less than or equal to max price.'
      failValidation(
        message,
        { minPrice: message, maxPrice: message },
        'search-min-price',
      )
      return
    }
    if ([minPrice, maxPrice].some((price) => price !== '' && Number(price) < 0)) {
      const message = 'Prices must be 0 or more.'
      const fields: Record<string, string> = {}
      if (minPrice !== '' && Number(minPrice) < 0) fields.minPrice = message
      if (maxPrice !== '' && Number(maxPrice) < 0) fields.maxPrice = message
      failValidation(
        message,
        fields,
        fields.minPrice ? 'search-min-price' : 'search-max-price',
      )
      return
    }
    for (const [key, price, inputId] of [
      ['minPrice', minPrice, 'search-min-price'],
      ['maxPrice', maxPrice, 'search-max-price'],
    ]) {
      if (price && !validPrice(price)) {
        const message = 'Use up to 8 digits and 2 decimal places for the price.'
        failValidation(message, { [key]: message }, inputId)
        return
      }
    }
    setError('')
    setFieldErrors({})
    const filters: EventFilters = {}
    if (q.trim()) filters.q = q.trim()
    if (category) filters.category = category
    if (venue.trim()) filters.venue = venue.trim()
    if (dateFrom) filters.date_from = dateFrom
    if (dateTo) filters.date_to = dateTo
    if (minPrice) filters.min_price = minPrice
    if (maxPrice) filters.max_price = maxPrice
    setFiltersOpen(false)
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
    setFieldErrors({})
    onClear()
  }

  const errorProps = (key: string, inputId: string) =>
    fieldErrors[key]
      ? {
          'aria-invalid': true as const,
          'aria-describedby': `${inputId}-error`,
        }
      : { 'aria-invalid': undefined, 'aria-describedby': undefined }

  // Field-level copy of the top alert (no role="alert" here — the summary
  // alert below announces once; the field text is read via describedby).
  const fieldErrorText = (key: string, inputId: string) =>
    fieldErrors[key] ? (
      <p id={`${inputId}-error`} className="mt-1 text-xs font-medium text-danger">
        {fieldErrors[key]}
      </p>
    ) : null

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      role="search"
      aria-label="Find events"
      className="tb-search"
    >
      <h2 className="sr-only">Find an event</h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="search-q" className="sr-only">
            Search events
          </label>
          <input
            id="search-q"
            name="q"
            autoComplete="off"
            spellCheck={false}
            type="search"
            maxLength={200}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Event or venue"
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          className="tb-primary min-w-11 px-3 sm:px-5"
        >
          <Search size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
          <span className="max-sm:sr-only">Search</span>
        </button>
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="advanced-search-filters"
          onClick={() => setFiltersOpen((open) => !open)}
          className="tb-secondary min-w-11 px-3 aria-expanded:bg-panel sm:px-4"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
            <span className="max-[370px]:sr-only">Filters</span>
            {filterCount > 0 && (
              <span aria-hidden="true" className="rounded-full bg-panel px-1.5 py-0.5 text-xs tabular-nums">
                {filterCount}
              </span>
            )}
          </span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            focusable="false"
            className={`hidden text-muted motion-safe:transition-transform motion-safe:duration-150 sm:block ${filtersOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>
      <div
        id="advanced-search-filters"
        hidden={!filtersOpen}
        className={`${filtersOpen ? 'grid' : 'hidden'} mt-4 grid-cols-2 gap-3 border-t border-line pt-4 lg:grid-cols-4`}
      >
        <div>
          <label
            htmlFor="search-category"
            className="mb-1 block text-sm font-medium"
          >
            Category
          </label>
          <select
            id="search-category"
            name="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c[0].toUpperCase() + c.slice(1)}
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
            name="venue"
            maxLength={200}
            autoComplete="off"
            spellCheck={false}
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
            name="date_from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={inputClass}
            {...errorProps('dateFrom', 'search-from')}
          />
          {fieldErrorText('dateFrom', 'search-from')}
        </div>
        <div>
          <label htmlFor="search-to" className="mb-1 block text-sm font-medium">
            To date
          </label>
          <input
            id="search-to"
            name="date_to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={inputClass}
            {...errorProps('dateTo', 'search-to')}
          />
          {fieldErrorText('dateTo', 'search-to')}
        </div>
        <div className="col-span-2 grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="search-min-price"
              className="mb-1 block text-sm font-medium"
            >
              Min price
            </label>
            <input
              id="search-min-price"
              name="min_price"
              step="0.01"
              type="number"
              inputMode="decimal"
              min={0}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="₹"
              className={inputClass}
              {...errorProps('minPrice', 'search-min-price')}
            />
            {fieldErrorText('minPrice', 'search-min-price')}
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
              name="max_price"
              step="0.01"
              type="number"
              inputMode="decimal"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="₹"
              className={inputClass}
              {...errorProps('maxPrice', 'search-max-price')}
            />
            {fieldErrorText('maxPrice', 'search-max-price')}
          </div>
        </div>
        <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 self-end">
          <button type="button" onClick={handleClear} className="tb-secondary px-3">
            Clear filters
          </button>
          <button type="submit" className="tb-primary px-3">Apply filters</button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </form>
  )
}
