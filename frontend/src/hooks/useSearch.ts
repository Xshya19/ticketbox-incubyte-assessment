import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { EventFilters } from '../api/events'

const FILTER_KEYS = [
  'q',
  'category',
  'venue',
  'date_from',
  'date_to',
  'min_price',
  'max_price',
] as const

const CATEGORIES = new Set([
  'concert',
  'conference',
  'sports',
  'theatre',
  'other',
])

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export function validPrice(value: string): boolean {
  return /^\d{1,8}(?:\.\d{1,2})?$/.test(value)
}

function cleanFilters(filters: EventFilters): EventFilters {
  const clean: EventFilters = {}
  const values = filters as Record<string, unknown>
  for (const key of FILTER_KEYS) {
    const raw = values[key]
    if (typeof raw !== 'string') continue
    const value = raw.trim()
    if (!value) continue
    if (key === 'category') {
      if (CATEGORIES.has(value)) clean.category = value
    } else if (key === 'date_from' || key === 'date_to') {
      if (validDate(value)) clean[key] = value
    } else if (key === 'min_price' || key === 'max_price') {
      if (validPrice(value)) clean[key] = value
    } else if (value.length <= 200) {
      clean[key] = value
    }
  }
  return clean
}

function filtersFromParams(params: URLSearchParams): EventFilters {
  const values: Record<string, string> = {}
  for (const key of FILTER_KEYS) {
    const value = params.get(key)
    if (value !== null) values[key] = value
  }
  return cleanFilters(values)
}

function pageFromParams(params: URLSearchParams): number {
  const raw = params.get('page')
  if (!raw || !/^\d+$/.test(raw)) return 1
  const page = Number(raw)
  return Number.isSafeInteger(page) && page > 0 ? page : 1
}

function toParams(filters: EventFilters, page: number): URLSearchParams {
  const params = new URLSearchParams()
  const clean = cleanFilters(filters)
  for (const key of FILTER_KEYS) {
    const value = clean[key]
    if (value) params.set(key, value)
  }
  if (page > 1) params.set('page', String(page))
  return params
}

/** Submitted dashboard search state, stored in the URL for sharing and history. */
export function useSearch() {
  const [searchParams, setSearchParams] = useSearchParams()
  const appliedFilters = filtersFromParams(searchParams)
  const page = pageFromParams(searchParams)
  const filterKey = toParams(appliedFilters, 1).toString()

  // Drop unsupported parameters and normalize invalid values from copied URLs.
  useEffect(() => {
    const canonical = toParams(appliedFilters, page)
    if (canonical.toString() !== searchParams.toString()) {
      setSearchParams(canonical, { replace: true })
    }
  }, [appliedFilters, page, searchParams, setSearchParams])

  const applyFilters = (filters: EventFilters) => {
    setSearchParams(toParams(filters, 1))
  }

  const clearFilters = () => {
    setSearchParams(new URLSearchParams())
  }

  const setPage = (nextPage: number) => {
    const safePage = Number.isSafeInteger(nextPage) && nextPage > 0 ? nextPage : 1
    setSearchParams(toParams(appliedFilters, safePage))
  }

  return { appliedFilters, page, filterKey, applyFilters, clearFilters, setPage }
}
