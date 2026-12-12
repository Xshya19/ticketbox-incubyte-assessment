import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchFilters from '../src/components/SearchFilters'
import { renderWithProviders } from './test-utils'

describe('SearchFilters (deep)', () => {
  const onSearch = vi.fn()
  const onClear = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
  })

  async function renderFilters(user?: ReturnType<typeof userEvent.setup>) {
    renderWithProviders(
      <SearchFilters onSearch={onSearch} onClear={onClear} />,
    )
    if (user) {
      await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    }
  }

  async function fillAll(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert')
    await user.type(screen.getByLabelText(/venue/i), 'Town Hall')
    await user.type(screen.getByLabelText(/from date/i), '2026-12-01')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-31')
    await user.type(screen.getByLabelText(/min price/i), '500')
    await user.type(screen.getByLabelText(/max price/i), '2000')
  }

  it('submits every filter in one payload', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledTimes(1)
    expect(onSearch).toHaveBeenCalledWith({
      q: 'rock',
      category: 'concert',
      venue: 'Town Hall',
      date_from: '2026-12-01',
      date_to: '2026-12-31',
      min_price: '500',
      max_price: '2000',
    })
  })

  it('submitting with no filters sends an empty object', async () => {
    const user = userEvent.setup()
    await renderFilters()
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({})
  })

  it('whitespace-only search text and venue are dropped, not sent', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/search events/i), '   ')
    await user.type(screen.getByLabelText(/venue/i), '  ')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({})
  })

  it('leading/trailing spaces in the search text are trimmed', async () => {
    const user = userEvent.setup()
    await renderFilters()
    await user.type(screen.getByLabelText(/search events/i), '  jazz  ')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({ q: 'jazz' })
  })

  it('typing does not submit until Search is clicked', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.selectOptions(screen.getByLabelText(/category/i), 'sports')
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('rejects min price above max price instead of sending a nonsense range', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/min price/i), '2000')
    await user.type(screen.getByLabelText(/max price/i), '500')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    // Summary alert + per-field copies of the same message.
    expect(
      (await screen.findAllByText(/min price must be less than or equal to max price/i))
        .length,
    ).toBeGreaterThan(0)
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('equal min and max price is a valid single-price search', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/min price/i), '1000')
    await user.type(screen.getByLabelText(/max price/i), '1000')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({
      min_price: '1000',
      max_price: '1000',
    })
  })

  it('equal from and to dates are valid (a single-day search)', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/from date/i), '2026-12-20')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-20')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({
      date_from: '2026-12-20',
      date_to: '2026-12-20',
    })
  })

  it('a date-order error clears once the dates are fixed and the search goes through', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/from date/i), '2026-12-31')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-01')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(
      (await screen.findAllByText(/date from must be on or before date to/i))
        .length,
    ).toBeGreaterThan(0)
    expect(onSearch).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText(/to date/i))
    await user.type(screen.getByLabelText(/to date/i), '2026-12-31')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({
      date_from: '2026-12-31',
      date_to: '2026-12-31',
    })
    expect(
      screen.queryByText(/date from must be on or before date to/i),
    ).not.toBeInTheDocument()
  })

  it('Clear filters resets every field, clears the error and calls onClear', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(
      (screen.getByLabelText(/search events/i) as HTMLInputElement).value,
    ).toBe('')
    expect(
      (screen.getByLabelText(/category/i) as HTMLSelectElement).value,
    ).toBe('')
    expect((screen.getByLabelText(/venue/i) as HTMLInputElement).value).toBe('')
    expect(
      (screen.getByLabelText(/from date/i) as HTMLInputElement).value,
    ).toBe('')
    expect(
      (screen.getByLabelText(/to date/i) as HTMLInputElement).value,
    ).toBe('')
    expect(
      (screen.getByLabelText(/min price/i) as HTMLInputElement).value,
    ).toBe('')
    expect(
      (screen.getByLabelText(/max price/i) as HTMLInputElement).value,
    ).toBe('')
  })

  it('Clear filters also clears a date-order error', async () => {
    const user = userEvent.setup()
    await renderFilters(user)
    await user.type(screen.getByLabelText(/from date/i), '2026-12-31')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-01')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(
      (await screen.findAllByText(/date from must be on or before date to/i))
        .length,
    ).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(
      screen.queryByText(/date from must be on or before date to/i),
    ).not.toBeInTheDocument()
  })
})
