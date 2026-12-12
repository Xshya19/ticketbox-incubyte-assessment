import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AddSeatsControl from '../src/components/AddSeatsControl'
import { makeEvent } from './test-utils'
import { ToastProvider } from '../src/components/Toast'

const mockMutate = vi.fn()
let pending = false

vi.mock('../src/hooks/useAddSeats', () => ({
  useAddSeats: () => ({
    mutate: mockMutate,
    isPending: pending,
  }),
}))

function renderControl() {
  return render(
    <ToastProvider>
      <AddSeatsControl event={makeEvent()} />
    </ToastProvider>,
  )
}

describe('AddSeatsControl final fix wave', () => {
  it('submits once when not pending', async () => {
    const user = userEvent.setup()
    pending = false
    mockMutate.mockClear()
    renderControl()
    await user.type(screen.getByLabelText(/seats to add/i), '5')
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    expect(mockMutate).toHaveBeenCalledTimes(1)
  })

  it('pairs its validation error with the input for assistive technology', async () => {
    const user = userEvent.setup()
    pending = false
    renderControl()
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    const input = screen.getByLabelText(/seats to add/i)
    expect(await screen.findByText(/whole number of 1 or more/i)).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const describedBy = input.getAttribute('aria-describedby') ?? ''
    expect(describedBy).not.toBe('')
    expect(document.getElementById(describedBy)).toHaveTextContent(
      /whole number of 1 or more/i,
    )
  })

  it('clears the inline validation error as soon as the organizer corrects the value', async () => {
    const user = userEvent.setup()
    pending = false
    renderControl()
    const input = screen.getByLabelText(/seats to add/i)
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/whole number/i)
    await user.type(input, '4')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('does not submit while a request is pending', async () => {
    const user = userEvent.setup()
    // The mutation is already in flight (isPending true); Enter
    // submits the form even though the button is disabled, so the
    // submit handler itself must guard — this test pins that guard.
    pending = true
    mockMutate.mockClear()
    renderControl()
    await user.type(screen.getByLabelText(/seats to add/i), '5')
    const form = screen
      .getByLabelText(/seats to add/i)
      .closest('form') as HTMLFormElement
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(mockMutate).not.toHaveBeenCalled()
  })
})
