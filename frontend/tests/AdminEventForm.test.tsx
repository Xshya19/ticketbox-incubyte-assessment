// The edit round-trip test below only catches the UTC-vs-local bug
// outside UTC, so pin this file to Asia/Kolkata: 13:30 UTC is 19:00 IST.
process.env.TZ = 'Asia/Kolkata'

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import AdminEventForm from '../src/components/AdminEventForm'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', () => ({
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  getEvent: vi.fn(),
}))

import { createEvent, getEvent, updateEvent } from '../src/api/events'

const mockedCreateEvent = vi.mocked(createEvent)
const mockedUpdateEvent = vi.mocked(updateEvent)
const mockedGetEvent = vi.mocked(getEvent)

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

  it('edit mode pre-fills the form and submits the original date_time unchanged when only the name changes', async () => {
    const user = userEvent.setup()
    const event = makeEvent({ date_time: '2026-12-20T13:30:00Z' })
    mockedGetEvent.mockResolvedValue(event)
    mockedUpdateEvent.mockResolvedValue({
      ...event,
      name: 'Rock Night Live Edited',
    })
    renderWithProviders(
      <Routes>
        <Route
          path="/admin/events/:id/edit"
          element={<AdminEventForm />}
        />
        <Route path="/admin" element={<p>Admin page</p>} />
      </Routes>,
      { route: `/admin/events/${event.id}/edit` },
    )
    const dateInput = (await screen.findByLabelText(
      /date and time/i,
    )) as HTMLInputElement
    // 13:30 UTC is 19:00 in Asia/Kolkata; the input shows local time.
    expect(dateInput.value).toBe('2026-12-20T19:00')
    expect(
      (screen.getByLabelText(/event name/i) as HTMLInputElement).value,
    ).toBe('Rock Night Live')
    expect(
      (screen.getByLabelText(/event code/i) as HTMLInputElement).value,
    ).toBe('EVT-0001')
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(
      screen.getByLabelText(/event name/i),
      'Rock Night Live Edited',
    )
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(mockedUpdateEvent).toHaveBeenCalled())
    expect(mockedUpdateEvent).toHaveBeenCalledWith(
      event.id,
      expect.objectContaining({
        code: 'EVT-0001',
        name: 'Rock Night Live Edited',
        expected_seats_available: event.seats_available,
      }),
    )
    // Same instant as the fetched event: `toISOString()` renders the
    // milliseconds (…T13:30:00.000Z), so compare parsed times, not strings.
    const submitted = mockedUpdateEvent.mock.calls[0][1]
    expect(new Date(submitted.date_time).getTime()).toBe(
      new Date(event.date_time).getTime(),
    )
  })

  it('shows field errors and does not submit when required fields are empty', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockClear()
    renderWithProviders(<AdminEventForm />)
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Event name is required.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Venue is required.')).toBeInTheDocument()
    expect(screen.getByText('Date and time is required.')).toBeInTheDocument()
    expect(screen.getByText('Ticket price is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Seats available is required.'),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })

  it('shows a field error instead of throwing when the date is empty', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockClear()
    renderWithProviders(<AdminEventForm />)
    fillValidForm()
    fireEvent.change(screen.getByLabelText(/date and time/i), {
      target: { value: '' },
    })
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Date and time is required.'),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })

  it('associates field errors with their inputs and focuses the first invalid field', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockClear()
    renderWithProviders(<AdminEventForm />)
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(await screen.findByText('Event name is required.')).toBeInTheDocument()
    const nameInput = screen.getByLabelText(/event name/i)
    expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    expect(nameInput).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('event-name-error'),
    )
    expect(document.getElementById('event-name-error')).toHaveTextContent(
      'Event name is required.',
    )
    // First invalid field in the form is the event code.
    expect(screen.getByLabelText(/event code/i)).toHaveFocus()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })

  it('associates an API field error with its input and focuses it', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockRejectedValue(
      apiErrorWithDetails({
        name: ['An event with this name already exists.'],
      }),
    )
    renderWithProviders(<AdminEventForm />)
    fillValidForm()
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('An event with this name already exists.'),
    ).toBeInTheDocument()
    const nameInput = screen.getByLabelText(/event name/i)
    expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    expect(nameInput).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('event-name-error'),
    )
    expect(nameInput).toHaveFocus()
  })

  it('shows a field error instead of submitting 0 when price and seats are empty', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockClear()
    renderWithProviders(<AdminEventForm />)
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
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Ticket price is required.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Seats available is required.'),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })
})

describe('AdminEventForm final fix wave', () => {
  it('preserves non-zero seconds on a rename-only edit save', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(
      makeEvent({ date_time: '2026-12-20T13:30:45Z' }),
    )
    mockedUpdateEvent.mockResolvedValue({
      ...makeEvent({ date_time: '2026-12-20T13:30:45Z' }),
      name: 'Rock Night Live Edited',
    })
    renderWithProviders(
      <Routes>
        <Route
          path="/admin/events/:id/edit"
          element={<AdminEventForm />}
        />
        <Route path="/admin" element={<p>Admin page</p>} />
      </Routes>,
      { route: `/admin/events/${makeEvent().id}/edit` },
    )
    const dateInput = (await screen.findByLabelText(
      /date and time/i,
    )) as HTMLInputElement
    // 13:30:45 UTC is 19:00:45 in Asia/Kolkata; the input must keep
    // the seconds, or a rename-only save silently shifts the event.
    expect(dateInput.value).toBe('2026-12-20T19:00:45')
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(
      screen.getByLabelText(/event name/i),
      'Rock Night Live Edited',
    )
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(mockedUpdateEvent).toHaveBeenCalled())
    const submitted = mockedUpdateEvent.mock.calls[0][1]
    expect(new Date(submitted.date_time).getTime()).toBe(
      new Date('2026-12-20T13:30:45Z').getTime(),
    )
  })

  it('keeps typed edits when a background refetch changes the event', async () => {
    // Render with our own QueryClient so the test can simulate a
    // background refetch by writing fresh event data into the cache
    // (exactly what a window-focus refetch does).
    const { QueryClient, QueryClientProvider } = await import(
      '@tanstack/react-query'
    )
    const { render } = await import('@testing-library/react')
    const { MemoryRouter } = await import('react-router-dom')
    const { ToastProvider } = await import('../src/components/Toast')
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={[`/admin/events/${makeEvent().id}/edit`]}
        >
          <ToastProvider>
            <Routes>
              <Route
                path="/admin/events/:id/edit"
                element={<AdminEventForm />}
              />
              <Route path="/admin" element={<p>Admin page</p>} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByLabelText(/date and time/i)
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(screen.getByLabelText(/event name/i), 'My Edited Name')
    // Background refetch returns a changed event (e.g. seats moved).
    queryClient.setQueryData(['event', makeEvent().id], {
      ...makeEvent(),
      name: 'Refetched Name',
      seats_available: 41,
    })
    // The "Editing …" line renders from the query data, not the form
    // fields, so waiting for it proves the refetched event actually
    // arrived before the assertion runs (without this, a waitFor on
    // the typed value would pass instantly, before the wipe lands).
    await screen.findByText('Editing Refetched Name.')
    expect(
      (screen.getByLabelText(/event name/i) as HTMLInputElement).value,
    ).toBe('My Edited Name')
  })

  it('keeps the edit form values visible after an inventory conflict', async () => {
    const user = userEvent.setup()
    const event = makeEvent({ seats_available: 10, total_seats: 10 })
    mockedGetEvent.mockResolvedValue(event)
    mockedUpdateEvent.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: {
            code: 'INVENTORY_CHANGED',
            message:
              'Event inventory changed while you were editing. Reload the event and try again.',
          },
        },
      },
    })
    renderWithProviders(
      <Routes>
        <Route path="/admin/events/:id/edit" element={<AdminEventForm />} />
        <Route path="/admin" element={<p>Admin page</p>} />
      </Routes>,
      { route: `/admin/events/${event.id}/edit` },
    )
    await screen.findByLabelText(/date and time/i)
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(screen.getByLabelText(/event name/i), 'Keep My Draft')
    await user.clear(screen.getByLabelText(/venue/i))
    await user.type(screen.getByLabelText(/venue/i), 'Draft venue')
    await user.clear(screen.getByLabelText(/seats available/i))
    await user.type(screen.getByLabelText(/seats available/i), '6')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/inventory changed/i)
    expect((screen.getByLabelText(/event name/i) as HTMLInputElement).value).toBe(
      'Keep My Draft',
    )
    expect((screen.getByLabelText(/venue/i) as HTMLInputElement).value).toBe(
      'Draft venue',
    )
    expect(
      (screen.getByLabelText(/seats available/i) as HTMLInputElement).value,
    ).toBe('6')
    expect(mockedUpdateEvent).toHaveBeenCalledWith(
      event.id,
      expect.objectContaining({
        seats_available: 6,
        expected_seats_available: 10,
      }),
    )
  })

  it('refreshes the inventory version after a conflict so a reviewed draft can be retried', async () => {
    const user = userEvent.setup()
    const event = makeEvent({ seats_available: 10, total_seats: 10 })
    const currentEvent = { ...event, seats_available: 8 }
    mockedGetEvent.mockResolvedValueOnce(event).mockResolvedValueOnce(currentEvent)
    mockedUpdateEvent
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: { error: { code: 'INVENTORY_CHANGED', message: 'Inventory changed.' } },
        },
      })
      .mockResolvedValueOnce({ ...currentEvent, name: 'Reviewed draft' })
    renderWithProviders(
      <Routes>
        <Route path="/admin/events/:id/edit" element={<AdminEventForm />} />
        <Route path="/admin" element={<p>Admin page</p>} />
      </Routes>,
      { route: `/admin/events/${event.id}/edit` },
    )
    await screen.findByLabelText(/date and time/i)
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(screen.getByLabelText(/event name/i), 'Reviewed draft')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/current available seats: 8/i)
    expect(mockedGetEvent).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(mockedUpdateEvent).toHaveBeenCalledTimes(2))
    expect(mockedUpdateEvent.mock.calls[1][1]).toMatchObject({
      name: 'Reviewed draft',
      expected_seats_available: 8,
    })
  })

  it('blocks another save when inventory could not be refreshed after a conflict', async () => {
    const user = userEvent.setup()
    const event = makeEvent({ seats_available: 10, total_seats: 10 })
    mockedGetEvent.mockResolvedValueOnce(event).mockRejectedValueOnce(new Error('offline'))
    mockedUpdateEvent.mockRejectedValueOnce({
      response: {
        status: 409,
        data: { error: { code: 'INVENTORY_CHANGED', message: 'Inventory changed.' } },
      },
    })
    renderWithProviders(
      <Routes>
        <Route path="/admin/events/:id/edit" element={<AdminEventForm />} />
        <Route path="/admin" element={<p>Admin page</p>} />
      </Routes>,
      { route: `/admin/events/${event.id}/edit` },
    )
    await screen.findByLabelText(/date and time/i)
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/reload this page before saving/i)
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
    expect(mockedUpdateEvent).toHaveBeenCalledTimes(1)
  })

  it('preserves the original instant for an unchanged repeated local DST hour', async () => {
    const originalTimezone = process.env.TZ
    process.env.TZ = 'America/Chicago'
    try {
      const user = userEvent.setup()
      const event = makeEvent({ date_time: '2026-11-01T07:30:00Z' })
      mockedGetEvent.mockResolvedValue(event)
      mockedUpdateEvent.mockResolvedValue({
        ...event,
        name: 'Repeated hour edit',
      })
      renderWithProviders(
        <Routes>
          <Route path="/admin/events/:id/edit" element={<AdminEventForm />} />
          <Route path="/admin" element={<p>Admin page</p>} />
        </Routes>,
        { route: `/admin/events/${event.id}/edit` },
      )
      const dateInput = (await screen.findByLabelText(
        /date and time/i,
      )) as HTMLInputElement
      // 07:30Z is the second 01:30 during the fall-back transition.
      // Parsing the local input by itself would select the first 01:30.
      expect(dateInput.value).toBe('2026-11-01T01:30')
      await user.clear(screen.getByLabelText(/event name/i))
      await user.type(screen.getByLabelText(/event name/i), 'Repeated hour edit')
      await user.click(screen.getByRole('button', { name: /save changes/i }))
      await waitFor(() => expect(mockedUpdateEvent).toHaveBeenCalled())
      expect(mockedUpdateEvent.mock.calls[0][1].date_time).toBe(event.date_time)
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ
      else process.env.TZ = originalTimezone
    }
  })

  it('writes the saved event into its detail cache before leaving edit mode', async () => {
    const { QueryClient, QueryClientProvider } = await import(
      '@tanstack/react-query'
    )
    const { render } = await import('@testing-library/react')
    const { MemoryRouter } = await import('react-router-dom')
    const { ToastProvider } = await import('../src/components/Toast')
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const user = userEvent.setup()
    const event = makeEvent({ seats_available: 10, total_seats: 10 })
    const savedEvent = { ...event, name: 'Saved name', venue: 'Saved venue' }
    mockedGetEvent.mockResolvedValue(event)
    mockedUpdateEvent.mockResolvedValue(savedEvent)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/admin/events/${event.id}/edit`]}>
          <ToastProvider>
            <Routes>
              <Route
                path="/admin/events/:id/edit"
                element={<AdminEventForm />}
              />
              <Route path="/admin" element={<p>Admin page</p>} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByLabelText(/date and time/i)
    await user.clear(screen.getByLabelText(/event name/i))
    await user.type(screen.getByLabelText(/event name/i), 'Saved name')
    await user.clear(screen.getByLabelText(/venue/i))
    await user.type(screen.getByLabelText(/venue/i), 'Saved venue')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    await screen.findByText('Admin page')
    expect(queryClient.getQueryData(['event', event.id])).toMatchObject({
      name: 'Saved name',
      venue: 'Saved venue',
    })
  })
})
