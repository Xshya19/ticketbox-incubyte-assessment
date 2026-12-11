import { useEffect, useState, type FormEvent } from 'react'
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react'
import type { EventFilters } from '../api/events'

interface SearchFiltersProps {
  initialFilters?: EventFilters
  onSearch: (filters: EventFilters) => void
  onClear: () => void
}

const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'other']

/** Index-bar fields: underline-only on paper; keyboard focus gets a
 * full outline (web-design-guidelines: focus must be clearly visible),
 * mouse focus only darkens the underline. */
const inputClass =
  'min-h-11 w-full border-b-2 border-control-edge bg-transparent px-0 py-2 text-base text-ink placeholder:text-muted focus:border-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus lg:text-sm'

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
      className="border-y-2 border-ink px-0 py-5"
    >
      <div className="mb-3 sm:mb-4">
        <h2 className="font-display text-lg font-bold tracking-tight sm:text-xl">
          Find an event
        </h2>
        <p className="mt-1 hidden text-sm text-muted sm:block">
          Narrow the lineup by name, venue, date, or ticket price.
        </p>
      </div>
      <div className="flex items-end gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="search-q" className="mb-1 block text-sm font-medium">
            Search events
          </label>
          <input
            id="search-q"
            name="q"
            autoComplete="off"
            spellCheck={false}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Event name"
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 shrink-0 items-center gap-2 bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96] sm:px-5"
        >
          <Search size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
          Search
        </button>
      </div>
      <button
        type="button"
        aria-expanded={filtersOpen}
        aria-controls="advanced-search-filters"
        onClick={() => setFiltersOpen((open) => !open)}
        className="mt-2 flex min-h-11 w-full items-center justify-between border border-control-edge bg-transparent px-3 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
          Filters
        </span>
        <ChevronDown
          size={18}
          strokeWidth={2}
          aria-hidden="true"
          focusable="false"
          className={`text-muted motion-safe:transition-transform motion-safe:duration-150 ${
            filtersOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      <div
        id="advanced-search-filters"
        className={`${filtersOpen ? 'grid' : 'hidden'} mt-3 grid-cols-1 gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3`}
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
              name="min_price"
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
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className={`${filtersOpen ? 'flex' : 'hidden'} mt-3 gap-3 sm:flex`}>
        <button
          type="button"
          onClick={handleClear}
          className="min-h-11 border border-control-edge bg-transparent px-5 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Clear filters
        </button>
      </div>
    </form>
  )
}
