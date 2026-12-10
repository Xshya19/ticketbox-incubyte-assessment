import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BookingCard from '../src/components/BookingCard'
import { makeBooking, renderWithProviders } from './test-utils'

describe('BookingCard', () => {
  it('shows event name, ticket count, total price and status', () => {
    renderWithProviders(
      <BookingCard booking={makeBooking()} onCancel={() => {}} />,
    )
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText(/2 tickets/)).toBeInTheDocument()
    expect(screen.getByText('₹3,000')).toBeInTheDocument()
    expect(screen.getByText(/confirmed/i)).toBeInTheDocument()
  })

  it('hides the Cancel button when can_cancel is false', () => {
    renderWithProviders(
      <BookingCard
        booking={makeBooking({ can_cancel: false })}
        onCancel={() => {}}
      />,
    )
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument()
  })

  it('shows the Cancel button when can_cancel is true and calls onCancel', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    renderWithProviders(
      <BookingCard booking={makeBooking()} onCancel={onCancel} />,
    )
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    await user.click(cancel)
    expect(onCancel).toHaveBeenCalledWith(makeBooking())
  })

  it('renders a Cancelled badge for a cancelled booking', () => {
    renderWithProviders(
      <BookingCard
        booking={makeBooking({
          status: 'cancelled',
          can_cancel: false,
          cancelled_at: '2026-12-11T10:00:00Z',
        })}
        onCancel={() => {}}
      />,
    )
    expect(screen.getByText(/cancelled/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument()
  })

  it('renders ticket count and total price as separate elements, with no middle-dot separator', () => {
    renderWithProviders(
      <BookingCard booking={makeBooking()} onCancel={() => {}} />,
    )
    const tickets = screen.getByText(/2 tickets/)
    const price = screen.getByText('₹3,000')
    expect(tickets.closest('p')).not.toBe(price.closest('p'))
    expect(tickets.textContent).not.toContain('₹')
  })
})
