import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation, useNavigate } from 'react-router-dom'
import DashboardPage from '../src/pages/DashboardPage'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', () => ({
  listEvents: vi.fn(),
  searchEvents: vi.fn(),
  hasActiveFilters: (filters: Record<string, unknown>) =>
    Object.values(filters).some((v) => v !== undefined && v !== '' && v !== null),
}))

import { listEvents, searchEvents } from '../src/api/events'

const mockedListEvents = vi.mocked(listEvents)
const mockedSearchEvents = vi.mocked(searchEvents)

function pagedResults(results: ReturnType<typeof makeEvent>[], count = 1) {
  return { count, next: null, previous: null, results }
}

function LocationProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="location-search">{location.search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Back in history
      </button>
    </>
  )
}

describe('DashboardPage', () => {
  it('hydrates allowlisted search filters and page from the URL', async () => {
    mockedSearchEvents.mockResolvedValue(pagedResults([makeEvent()], 25))
    renderWithProviders(
      <>
        <DashboardPage />
        <LocationProbe />
      </>,
      {
        route:
          '/?q=%20jazz%20&category=sports&venue=Central%20Hall&page=2&tracking=secret',
      },
    )

    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByLabelText('Search events')).toHaveValue('jazz')
    expect(screen.getByLabelText('Category')).toHaveValue('sports')
    expect(screen.getByLabelText('Venue')).toHaveValue('Central Hall')
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent(
        '?q=jazz&category=sports&venue=Central+Hall&page=2',
      ),
    )
    expect(mockedSearchEvents).toHaveBeenCalledWith(
      { q: 'jazz', category: 'sports', venue: 'Central Hall' },
      2,
    )
  })

  it('drops unknown filters and resets a non-positive URL page to the default', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    renderWithProviders(
      <>
        <DashboardPage />
        <LocationProbe />
      </>,
      { route: '/?category=not-a-category&page=0&debug=on' },
    )

    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByLabelText('Category')).toHaveValue('')
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent(''),
    )
    expect(mockedListEvents).toHaveBeenCalledWith(1)
  })

  it('restores submitted filters and page when navigating back after reset', async () => {
    const user = userEvent.setup()
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 12))
    mockedSearchEvents.mockResolvedValue(pagedResults([makeEvent()], 12))
    renderWithProviders(
      <>
        <DashboardPage />
        <LocationProbe />
      </>,
    )

    await screen.findByText('Rock Night Live')
    await user.type(screen.getByLabelText('Search events'), 'jazz')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent('?q=jazz'),
    )
    await user.click(screen.getByRole('button', { name: 'Page 2' }))
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent(
        '?q=jazz&page=2',
      ),
    )
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent(''),
    )
    expect(screen.getByLabelText('Search events')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Back in history' }))
    await waitFor(() =>
      expect(screen.getByTestId('location-search')).toHaveTextContent(
        '?q=jazz&page=2',
      ),
    )
    expect(screen.getByLabelText('Search events')).toHaveValue('jazz')
    await waitFor(() =>
      expect(mockedSearchEvents).toHaveBeenLastCalledWith({ q: 'jazz' }, 2),
    )
  })

  it('opens with a theatre hero that scrolls to event search', async () => {
    mockedListEvents.mockResolvedValue(pagedResults([], 0))
    renderWithProviders(<DashboardPage />)

    expect(
      await screen.findByRole('heading', { name: /find your next great night/i }),
    ).toBeInTheDocument()
    const browse = screen.getByRole('link', { name: /find events/i })
    expect(browse).toHaveAttribute('href', '#event-search')
    expect(screen.getByRole('region', { name: /event discovery/i })).toBeInTheDocument()
  })

  it('prioritizes the hero image and reserves its intrinsic dimensions', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<DashboardPage />)

    const hero = screen
      .getByRole('region', { name: /event discovery/i })
      .querySelector('img')
    expect(hero).toHaveAttribute('fetchpriority', 'high')
    expect(hero).toHaveAttribute('width', '1440')
    expect(hero).toHaveAttribute('height', '720')
    expect(hero).not.toHaveAttribute('loading', 'lazy')
  })

  it('shows skeletons while loading', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<DashboardPage />)
    expect(
      screen.getByRole('status', { name: /loading events/i }),
    ).toBeInTheDocument()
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

  it('groups the listings under month headings in API order', async () => {
    mockedListEvents.mockResolvedValue(
      pagedResults(
        [
          makeEvent({ date_time: '2026-12-20T13:30:00Z' }),
          makeEvent({
            id: 'evt-jan',
            name: 'January Jazz',
            date_time: '2027-01-15T13:30:00Z',
          }),
        ],
        2,
      ),
    )
    renderWithProviders(<DashboardPage />)
    expect(
      await screen.findByRole('heading', { name: /december 2026/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /january 2027/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('January Jazz')).toBeInTheDocument()
  })

  it('shows six pulsing skeleton rows shaped like listings while loading', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<DashboardPage />)
    const skeleton = screen.getByRole('status', { name: /loading events/i })
    expect(skeleton).toHaveAttribute('aria-live', 'polite')
    expect(skeleton.querySelectorAll('[aria-hidden="true"]')).toHaveLength(6)
    expect(skeleton.firstElementChild).toHaveClass('motion-safe:animate-pulse')
  })
})
