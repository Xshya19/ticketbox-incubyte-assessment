import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminEventForm from '../src/components/AdminEventForm'
import { renderWithProviders } from './test-utils'

vi.mock('../src/api/events', () => ({
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  getEvent: vi.fn(),
}))

import { createEvent } from '../src/api/events'

const mockedCreateEvent = vi.mocked(createEvent)

/** Fill every field with valid values so the form submits to the API. */
function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/event code/i), {
    target: { value: 'EVT-0001' },
  })
  fireEvent.change(screen.getByLabelText(/event name/i), {
    target: { value: 'Rock Night Live' },
  })
  fireEvent.change(screen.getByLabelText(/venue/i), {
    target: { value: 'Town Hall, Bhuj' },
  })
  fireEvent.change(screen.getByLabelText(/date and time/i), {
    target: { value: '2026-12-25T19:00' },
  })
  fireEvent.change(screen.getByLabelText(/ticket price/i), {
    target: { value: '1500' },
  })
  fireEvent.change(screen.getByLabelText(/seats available/i), {
    target: { value: '100' },
  })
}

function apiErrorWithDetails(details: Record<string, string[]>) {
  return {
    response: {
      data: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed.',
          details,
        },
      },
    },
  }
}

describe('AdminEventForm', () => {
  it('shows field errors from the API details map', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockRejectedValue(
      apiErrorWithDetails({
        code: ['An event with this code already exists.'],
      }),
    )
    renderWithProviders(<AdminEventForm />)
    fillValidForm()
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('An event with this code already exists.'),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).toHaveBeenCalled()
  })

  it('auto-uppercases the event code as you type', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AdminEventForm />)
    const codeInput = screen.getByLabelText(/event code/i) as HTMLInputElement
    await user.type(codeInput, 'evt-123')
    expect(codeInput.value).toBe('EVT-123')
  })

  it('disables the submit button while saving', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<AdminEventForm />)
    fillValidForm()
    const submit = screen.getByRole('button', { name: /create event/i })
    await user.click(submit)
    await waitFor(() => expect(submit).toBeDisabled())
    expect(mockedCreateEvent).toHaveBeenCalledTimes(1)
  })
})
