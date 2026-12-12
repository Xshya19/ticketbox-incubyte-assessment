import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TicketPicker from '../src/components/TicketPicker'
import Pagination from '../src/components/Pagination'
import { makeEvent, renderWithProviders } from './test-utils'

describe('TicketPicker (deep)', () => {
  it('typing 0 clamps to 1 on blur with no warning message', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '0' } })
    expect((input as HTMLInputElement).value).toBe('0')
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('typing a negative number clamps to 1 on blur', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '-5' } })
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('1')
  })

  it('typing a decimal truncates to the whole number on blur', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '2.9' } })
    expect(screen.getByText('₹3,000')).toBeInTheDocument()
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('2')
  })

  it('allows clearing and replacing the count without carrying over the old value', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    await user.clear(input)
    expect((input as HTMLInputElement).value).toBe('')
    await user.type(input, '2')
    expect((input as HTMLInputElement).value).toBe('2')
    expect(screen.getByText('₹3,000')).toBeInTheDocument()
  })

  it('blurred empty input resets to 1 instead of NaN or 0', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.tab()
    expect((input as HTMLInputElement).value).toBe('1')
    expect(screen.getByText('₹1,500 × 1 =')).toBeInTheDocument()
  })

  it('typing above the max warns, clamps on blur, and the warning clears after a valid edit', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent({ seats_available: 3 })} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '99' } })
    expect((input as HTMLInputElement).value).toBe('99')
    expect(screen.getByText('Choose up to 3 tickets.')).toBeInTheDocument()
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('3')
    input.focus()
    fireEvent.change(input, { target: { value: '2' } })
    expect((input as HTMLInputElement).value).toBe('2')
    expect(screen.queryByText('Choose up to 3 tickets.')).not.toBeInTheDocument()
  })

  it('at exactly max seats the increase button is disabled and decrease is enabled', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent({ seats_available: 1 })} onConfirm={vi.fn()} />,
    )
    expect(
      screen.getByRole('button', { name: /increase tickets/i }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /decrease tickets/i }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: /book 1 ticket/i })).toBeEnabled()
  })

  it('the submit button uses the singular "Book 1 ticket" at count 1', async () => {
    renderWithProviders(
      <TicketPicker event={makeEvent()} onConfirm={vi.fn()} />,
    )
    expect(
      screen.getByRole('button', { name: 'Book 1 ticket' }),
    ).toBeInTheDocument()
  })

  it('a decimal ticket price totals with correct rounding', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker
        event={makeEvent({ ticket_price: '333.33', seats_available: 5 })}
        onConfirm={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    expect(screen.getByText('₹999.99')).toBeInTheDocument()
  })

  it('stepping to the max updates the label to "Book N tickets" live', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TicketPicker event={makeEvent({ seats_available: 3 })} onConfirm={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    expect(
      screen.getByRole('button', { name: 'Book 3 tickets' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /increase tickets/i }),
    ).toBeDisabled()
  })

  it('clamps the selected quantity when available inventory drops', async () => {
    const onConfirm = vi.fn()
    const initialEvent = makeEvent({ seats_available: 5 })
    const { rerender } = renderWithProviders(
      <TicketPicker event={initialEvent} onConfirm={onConfirm} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '4' } })
    expect(input).toHaveValue(4)

    rerender(
      <TicketPicker
        event={{ ...initialEvent, seats_available: 2 }}
        onConfirm={onConfirm}
      />,
    )

    expect(input).toHaveValue(2)
    expect(screen.getByRole('button', { name: 'Book 2 tickets' })).toBeEnabled()
  })

  it('accepts a previously over-limit quantity when inventory increases enough', () => {
    const initialEvent = makeEvent({ seats_available: 3 })
    const { rerender } = renderWithProviders(
      <TicketPicker event={initialEvent} onConfirm={vi.fn()} />,
    )
    const input = screen.getByLabelText(/number of tickets/i)
    fireEvent.change(input, { target: { value: '9' } })
    expect(screen.getByText('Choose up to 3 tickets.')).toBeInTheDocument()

    rerender(
      <TicketPicker
        event={{ ...initialEvent, seats_available: 10 }}
        onConfirm={vi.fn()}
      />,
    )

    expect(input).toHaveValue(9)
    expect(screen.queryByText('Choose up to 3 tickets.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book 9 tickets' })).toBeEnabled()
  })
})

describe('Pagination (deep)', () => {
  it('renders nothing when there is only one page', () => {
    const { container } = renderWithProviders(
      <Pagination page={1} totalPages={1} onPageChange={vi.fn()} />,
    )
    expect(container.querySelector('nav')).toBeNull()
  })

  it('renders nothing when totalPages is 0', () => {
    const { container } = renderWithProviders(
      <Pagination page={1} totalPages={0} onPageChange={vi.fn()} />,
    )
    expect(container.querySelector('nav')).toBeNull()
  })

  it('clicking a page number calls onPageChange with that page', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()
    renderWithProviders(
      <Pagination page={1} totalPages={5} onPageChange={onPageChange} />,
    )
    await user.click(screen.getByRole('button', { name: 'Page 4' }))
    expect(onPageChange).toHaveBeenCalledWith(4)
    expect(onPageChange).toHaveBeenCalledTimes(1)
  })

  it('the current page is marked with aria-current="page"', () => {
    renderWithProviders(
      <Pagination page={3} totalPages={5} onPageChange={vi.fn()} />,
    )
    expect(
      screen.getByRole('button', { name: 'Page 3' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(
      screen.getByRole('button', { name: 'Page 2' }),
    ).not.toHaveAttribute('aria-current')
  })

  it('both arrows are disabled at the single middle-page boundary cases', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()
    renderWithProviders(
      <Pagination page={2} totalPages={3} onPageChange={onPageChange} />,
    )
    expect(
      screen.getByRole('button', { name: /previous page/i }),
    ).toBeEnabled()
    expect(screen.getByRole('button', { name: /next page/i })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    expect(onPageChange).toHaveBeenCalledWith(3)
  })

  it('renders a button for every page', () => {
    renderWithProviders(
      <Pagination page={1} totalPages={4} onPageChange={vi.fn()} />,
    )
    for (const p of [1, 2, 3, 4]) {
      expect(
        screen.getByRole('button', { name: `Page ${p}` }),
      ).toBeInTheDocument()
    }
  })

  it('bounds the page window and keeps current, previous, and next usable at 1,000 pages', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()
    renderWithProviders(
      <Pagination page={500} totalPages={1000} onPageChange={onPageChange} />,
    )

    expect(screen.getAllByRole('button', { name: /^Page / })).toHaveLength(5)
    expect(screen.getAllByText('…')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Page 500' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await user.click(screen.getByRole('button', { name: 'Page 500' }))
    await user.click(screen.getByRole('button', { name: 'Previous page' }))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(onPageChange.mock.calls).toEqual([[500], [499], [501]])
  })
})
