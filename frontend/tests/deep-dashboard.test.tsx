import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DashboardPage from '../src/pages/DashboardPage'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', () => ({
  listEvents: vi.fn(),
  searchEvents: vi.fn(),
  hasActiveFilters: (filters: Record<string, unknown>) =>
    Object.values(filters).some(
      (v) => v !== undefined && v !== '' && v !== null,
    ),
}))

import { listEvents, searchEvents } from '../src/api/events'

const mockedListEvents = vi.mocked(listEvents)
const mockedSearchEvents = vi.mocked(searchEvents)

function pagedResults(
  results: ReturnType<typeof makeEvent>[],
  count = results.length,
) {
  return { count, next: null, previous: null, results }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('DashboardPage (deep)', () => {
  it('retry after a load failure refetches and renders the events', async () => {
    const user = userEvent.setup()
    mockedListEvents
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(pagedResults([makeEvent()], 1))
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/couldn't load events/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(mockedListEvents).toHaveBeenCalledTimes(2)
  })

  it('retry after a second failure still shows the error state', async () => {
    const user = userEvent.setup()
    mockedListEvents.mockRejectedValue(new Error('boom'))
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/couldn't load events/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText(/couldn't load events/i)).toBeInTheDocument()
    expect(mockedListEvents).toHaveBeenCalledTimes(2)
  })

  it('empty search result shows the search empty state with a working Clear filters', async () => {
    const user = userEvent.setup()
    mockedSearchEvents.mockResolvedValue(pagedResults([], 0))
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    renderWithProviders(<DashboardPage />)
    await user.type(screen.getByLabelText(/search events/i), 'zzzz')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(
      await screen.findByRole('heading', {
        name: /no events match your search/i,
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /remove an applied filter to broaden your search/i,
      ),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Clear filters', exact: true }),
    )
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(mockedListEvents).toHaveBeenCalled()
  })

  it('removes one applied filter from an empty page and keeps the rest', async () => {
    const user = userEvent.setup()
    mockedSearchEvents.mockImplementation(async (filters) =>
      filters.q ? pagedResults([]) : pagedResults([makeEvent()]),
    )
    renderWithProviders(<DashboardPage />, {
      route: '/?q=unmatched&category=concert&page=3',
    })
    await screen.findByRole('heading', { name: 'No events match your search' })

    await user.click(screen.getByRole('button', { name: /^remove search “unmatched”$/i }))

    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^remove category concert$/i })).toBeVisible()
    expect(screen.queryByRole('button', { name: /^remove search “unmatched”$/i })).not.toBeInTheDocument()
    expect(mockedSearchEvents).toHaveBeenLastCalledWith({ category: 'concert' }, 1)
    expect(screen.getByRole('region', { name: 'Event results' })).toHaveFocus()
  })

  it('shows the singular result count for exactly one event', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    renderWithProviders(<DashboardPage />)
    // Header count plus the month-divider count both read "1 event".
    expect((await screen.findAllByText('1 event')).length).toBeGreaterThan(0)
  })

  it('Previous is disabled on page 1 and Next is disabled on the last page', async () => {
    const user = userEvent.setup()
    mockedListEvents
      .mockResolvedValueOnce(
        pagedResults([makeEvent()], 12),
      )
      .mockResolvedValueOnce(
        pagedResults([makeEvent({ name: 'Jazz Evening' })], 12),
      )
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/12 events/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /previous page/i }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: /next page/i })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    expect(await screen.findByText('Jazz Evening')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /next page/i }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /previous page/i }),
    ).toBeEnabled()
  })

  it('going back to page 1 serves the cached page without refetching', async () => {
    const user = userEvent.setup()
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([makeEvent()], 12))
      .mockResolvedValueOnce(
        pagedResults([makeEvent({ name: 'Jazz Evening' })], 12),
      )
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/12 events/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    expect(await screen.findByText('Jazz Evening')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /previous page/i }))
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    // Page 1 is still inside the 30 s staleTime, so React Query serves
    // the cache instead of a third request.
    expect(mockedListEvents).toHaveBeenCalledTimes(2)
  })

  it('searching from page 2 resets to page 1', async () => {
    const user = userEvent.setup()
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([makeEvent()], 25))
      .mockResolvedValueOnce(
        pagedResults([makeEvent({ name: 'Jazz Evening' })], 25),
      )
    mockedSearchEvents.mockResolvedValue(
      pagedResults([makeEvent({ name: 'Rock Night Live' })], 1),
    )
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/25 events/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    expect(await screen.findByText('Jazz Evening')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    await waitFor(() =>
      expect(mockedSearchEvents).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'rock' }),
        1,
      ),
    )
  })

  it('when the result count shrinks, the empty page offers a way back to results', async () => {
    // Count shrinks after the user is already on page 2 (e.g. events
    // deleted): page 2 now has no results, but events still exist.
    const user = userEvent.setup()
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([makeEvent()], 12))
      .mockResolvedValueOnce(pagedResults([], 5))
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/12 events/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    expect(
      await screen.findByRole('heading', { name: /no events on this page/i }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /show first page/i }))
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
  })

  it('a search that returns one page hides pagination', async () => {
    const user = userEvent.setup()
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 12))
    mockedSearchEvents.mockResolvedValue(
      pagedResults([makeEvent()], 1),
    )
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/12 events/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /next page/i }),
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    // Header count plus the month-divider count both read "1 event".
    expect((await screen.findAllByText('1 event')).length).toBeGreaterThan(0)
    expect(
      screen.queryByRole('button', { name: /next page/i }),
    ).not.toBeInTheDocument()
  })
})
