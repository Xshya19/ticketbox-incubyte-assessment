import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BookingCard from '../src/components/BookingCard'
import BookingConfirmation from '../src/components/BookingConfirmation'
import { formatTicketCode } from '../src/utils/ticketCode'
import { makeBooking, renderWithProviders } from './test-utils'

describe('ticket pass', () => {
  it('targets only the selected pass when printing from a list of bookings', async () => {
    const user = userEvent.setup()
    const second = makeBooking({ id: '33333333-3333-3333-3333-333333333333' })
    renderWithProviders(
      <>
        <BookingCard booking={makeBooking()} onCancel={() => {}} />
        <BookingCard booking={second} onCancel={() => {}} />
      </>,
    )
    for (const button of screen.getAllByRole('button', { name: 'Show ticket' })) {
      await user.click(button)
    }
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      const selected = document.querySelectorAll('[data-print-ticket]')
      expect(selected).toHaveLength(1)
      expect(selected[0]).toHaveTextContent('TBX1:33333333-3333-3333-3333-333333333333')
      window.dispatchEvent(new Event('afterprint'))
    })
    try {
      await user.click(screen.getAllByRole('button', { name: 'Print ticket' })[1])
      expect(print).toHaveBeenCalledTimes(1)
      expect(document.querySelector('[data-print-ticket]')).toBeNull()
    } finally {
      print.mockRestore()
    }
  })

  it('formats a selectable booking code without changing the booking id', () => {
    expect(formatTicketCode('22222222-2222-2222-2222-222222222222')).toBe(
      'TBX1:22222222-2222-2222-2222-222222222222',
    )
  })

  it('shows a locally generated QR and event details immediately after booking', () => {
    renderWithProviders(
      <BookingConfirmation message="Your booking is confirmed." booking={makeBooking()} />,
    )
    const success = screen.getByTestId('booking-confirmation')
    expect(success).toHaveTextContent('Your booking is confirmed.')
    expect(success).not.toHaveTextContent('TBX1:')
    expect(screen.getByRole('img', { name: /ticket for rock night live/i })).toBeInTheDocument()
    expect(screen.getByText('Town Hall, Bhuj')).toBeInTheDocument()
    expect(screen.getByText(/2 tickets/)).toBeInTheDocument()
    expect(screen.getByText('TBX1:22222222-2222-2222-2222-222222222222')).toBeInTheDocument()
  })

  it('moves focus to the booking confirmation heading when the pass appears', () => {
    renderWithProviders(
      <BookingConfirmation message="Your booking is confirmed." booking={makeBooking()} />,
    )
    const heading = screen.getByRole('heading', { name: 'Your booking is confirmed.' })
    expect(heading).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(heading)
  })

  it('keeps confirmed booking passes collapsed until requested', async () => {
    const user = userEvent.setup()
    renderWithProviders(<BookingCard booking={makeBooking()} onCancel={() => {}} />)
    expect(screen.queryByRole('img', { name: /ticket for rock night live/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show ticket' }))
    expect(screen.getByRole('img', { name: /ticket for rock night live/i })).toBeInTheDocument()
    expect(screen.getByText('₹3,000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide ticket' })).toBeInTheDocument()
  })

  it('does not offer a pass for cancelled bookings', () => {
    renderWithProviders(<BookingCard booking={makeBooking({ status: 'cancelled' })} onCancel={() => {}} />)
    expect(screen.queryByRole('button', { name: /ticket/i })).not.toBeInTheDocument()
    expect(screen.getByText(/cancelled/i)).toBeInTheDocument()
  })
})
