import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import EventDetailPage from '../src/pages/EventDetailPage'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../src/api/events')>()
  return {
    ...original,
    getEvent: vi.fn(),
    bookEvent: vi.fn(),
  }
})

import { bookEvent, getEvent } from '../src/api/events'

const mockedGetEvent = vi.mocked(getEvent)
const mockedBookEvent = vi.mocked(bookEvent)

describe('EventDetailPage', () => {
  it('renders the event detail and the ticket picker', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent())
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Town Hall, Bhuj')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /increase tickets/i }),
    ).toBeInTheDocument()
  })

  it('shows a confirm modal with the total before booking', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue({
      id: 'booking-1',
      event: {
        id: makeEvent().id,
        code: 'EVT-0001',
        name: 'Rock Night Live',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-20T13:30:00Z',
      },
      tickets: 2,
      total_price: '3000.00',
      status: 'confirmed',
      booked_at: '2026-12-11T00:00:00Z',
      cancelled_at: null,
      can_cancel: true,
    })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    const dialog = await screen.findByRole('dialog', {
      name: /confirm booking/i,
    })
    expect(dialog).toBeInTheDocument()
    // The modal repeats the total before the API call (the picker also
    // shows it live, so scope the assertion to the dialog).
    expect(within(dialog).getByText(/₹3,000/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^confirm$/i }))
    await waitFor(() =>
      expect(mockedBookEvent).toHaveBeenCalledWith(
        '11111111-1111-1111-1111-111111111111',
        2,
      ),
    )
  })

  it('shows a success toast and refreshes the event after booking', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue({
      id: 'booking-1',
      event: {
        id: makeEvent().id,
        code: 'EVT-0001',
        name: 'Rock Night Live',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-20T13:30:00Z',
      },
      tickets: 2,
      total_price: '3000.00',
      status: 'confirmed',
      booked_at: '2026-12-11T00:00:00Z',
      cancelled_at: null,
      can_cancel: true,
    })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    await user.click(screen.getByRole('button', { name: /^confirm$/i }))
    expect(
      await screen.findByText(/booked 2 tickets for rock night live/i),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(mockedGetEvent.mock.calls.length).toBeGreaterThan(1),
    )
  })
})
