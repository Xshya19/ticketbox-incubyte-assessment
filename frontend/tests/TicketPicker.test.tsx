import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TicketPicker from '../src/components/TicketPicker'
import { makeEvent, renderWithProviders } from './test-utils'

describe('TicketPicker', () => {
  it('increments and decrements the ticket count', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(3)
    await user.click(screen.getByRole('button', { name: /decrease tickets/i }))
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(2)
  })

  it('cannot go below 1 ticket', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: /decrease tickets/i }))
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(1)
    expect(
      screen.getByRole('button', { name: /decrease tickets/i }),
    ).toBeDisabled()
  })

  it('cannot exceed the seats available', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker
        event={makeEvent({ seats_available: 2 })}
        onConfirm={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    expect(screen.getByLabelText(/number of tickets/i)).toHaveValue(2)
  })

  it('typing above the seats available warns without rewriting, then clamps on blur', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker
        event={makeEvent({ seats_available: 42 })}
        onConfirm={vi.fn()}
      />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.type(input, '99')
    // Not rewritten mid-keystroke; the warning carries the limit.
    expect(input).toHaveValue(99)
    expect(screen.getByText(/choose up to 42 tickets/i)).toBeInTheDocument()
    await user.tab()
    expect(input).toHaveValue(42)
  })

  it('updates the total price live as the count changes', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    expect(screen.getByText('₹1,500 × 1 =')).toBeInTheDocument()
    expect(screen.getByText('₹1,500')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    expect(screen.getByText('₹1,500 × 2 =')).toBeInTheDocument()
    expect(screen.getByText('₹3,000')).toBeInTheDocument()
  })

  it('keeps a large live booking total exact', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker
        event={makeEvent({
          ticket_price: '99999999.99',
          seats_available: 2_147_483_647,
        })}
        onConfirm={vi.fn()}
      />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.type(input, '2147483647')
    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent ===
            '₹9,99,99,999.99 × 2147483647 = ₹2,14,74,83,64,67,85,25,163.53',
      ),
    ).toBeInTheDocument()
  })

  it('calls onConfirm with the count when booking is submitted', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={onConfirm} />,
    )
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(
      screen.getByRole('button', { name: /book 2 tickets/i }),
    )
    expect(onConfirm).toHaveBeenCalledWith(2)
  })
})
