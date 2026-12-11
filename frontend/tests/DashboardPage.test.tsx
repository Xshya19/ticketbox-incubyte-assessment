import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DashboardPage from '../src/pages/DashboardPage'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', () => ({
  listEvents: vi.fn(),
  searchEvents: vi.fn(),
  hasActiveFilters: (filters: Record<string, unknown>) =>
    Object.values(filters).some((v) => v !== undefined && v !== '' && v !== null),
}))

import { listEvents } from '../src/api/events'

const mockedListEvents = vi.mocked(listEvents)

function pagedResults(results: ReturnType<typeof makeEvent>[], count = 1) {
  return { count, next: null, previous: null, results }
}

describe('DashboardPage', () => {
  it('opens with a theatre hero that scrolls to event search', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([], 0))
    renderWithProviders(<DashboardPage />)

    expect(
      await screen.findByRole('heading', { name: /find your next great night/i }),
    ).toBeInTheDocument()
    const browse = screen.getByRole('link', { name: /browse events/i })
    expect(browse).toHaveAttribute('href', '#event-search')
    expect(screen.getByRole('region', { name: /event discovery/i })).toBeInTheDocument()
  })

  it('shows skeletons while loading', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<DashboardPage />)
    expect(screen.getByTestId('event-grid-skeleton')).toBeInTheDocument()
  })

  it('shows an empty state when there are no events', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([], 0))
    renderWithProviders(<DashboardPage />)
    expect(
      await screen.findByText(/no events/i),
    ).toBeInTheDocument()
  })

  it('shows an error and a retry button on failure', async () => {
    mockedListEvents.mockRejectedValue(new Error('boom'))
    renderWithProviders(<DashboardPage />)
    expect(
      await screen.findByText(/couldn't load events/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('shows the result count and paginates to the next page', async () => {    const user = userEvent.setup()
    mockedListEvents
      .mockResolvedValueOnce(
        pagedResults([makeEvent()], 12),
      )
      .mockResolvedValueOnce(pagedResults([makeEvent({ name: 'Jazz Evening' })], 12))
    // Simulate a next page by having the hook re-fetch: the component
    // drives pagination through the API count/next/previous envelope.
    renderWithProviders(<DashboardPage />)
    expect(await screen.findByText(/12 events/)).toBeInTheDocument()
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    const next = screen.getByRole('button', { name: /next/i })
    expect(next).toBeEnabled()
    await user.click(next)
    expect(await screen.findByText('Jazz Evening')).toBeInTheDocument()
    expect(mockedListEvents).toHaveBeenCalledTimes(2)
  })

  it('switches the grid to three columns at the 1100px breakpoint', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    renderWithProviders(<DashboardPage />)
    await screen.findByText('Rock Night Live')
    const grid = screen.getByTestId('event-grid')
    expect(grid.className).toContain('wide:grid-cols-3')
    expect(grid.className).not.toContain('xl:grid-cols-3')
  })

  it('skeleton grid switches to three columns at the 1100px breakpoint', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<DashboardPage />)
    const skeleton = screen.getByTestId('event-grid-skeleton')
    expect(skeleton).toHaveAttribute('role', 'status')
    expect(skeleton).toHaveAttribute('aria-live', 'polite')
    expect(skeleton.querySelectorAll('[aria-hidden="true"]')).toHaveLength(6)
    expect(skeleton.firstElementChild).toHaveClass('motion-safe:animate-pulse')
    expect(skeleton.className).toContain('wide:grid-cols-3')
    expect(skeleton.className).not.toContain('xl:grid-cols-3')
  })
})
