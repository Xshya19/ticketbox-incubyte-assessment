import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchFilters from '../src/components/SearchFilters'
import { renderWithProviders } from './test-utils'

describe('SearchFilters', () => {
  it('explains unsupported precision instead of dropping a price silently', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    renderWithProviders(<SearchFilters onSearch={onSearch} onClear={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.type(screen.getByLabelText('Max price'), '142.159')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(screen.getByLabelText('Max price')).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent(/decimal places/i)
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('submits the filter payload on Search', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    renderWithProviders(
      <SearchFilters onSearch={onSearch} onClear={vi.fn()} />,
    )
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({ q: 'rock', category: 'concert' })
  })

  it('clears all fields on Clear filters', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    renderWithProviders(
      <SearchFilters onSearch={vi.fn()} onClear={onClear} />,
    )
    await user.type(screen.getByLabelText(/search events/i), 'rock')
    await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    await user.type(screen.getByLabelText(/venue/i), 'Town Hall')
    await user.click(
      screen.getByRole('button', { name: /clear filters/i }),
    )
    expect(screen.getByLabelText(/search events/i)).toHaveValue('')
    expect(screen.getByLabelText(/venue/i)).toHaveValue('')
    expect(onClear).toHaveBeenCalled()
  })

  it('shows a validation message when date from is after date to', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    renderWithProviders(
      <SearchFilters onSearch={onSearch} onClear={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    await user.type(screen.getByLabelText(/from date/i), '2026-12-20')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-10')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    // The summary alert plus the two field-level copies of the message.
    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(/date from must be on or before date to/i)
    expect(
      screen.getAllByText(/date from must be on or before date to/i).length,
    ).toBeGreaterThan(0)
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('associates a date-range error with both date fields and focuses the first', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <SearchFilters onSearch={vi.fn()} onClear={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    await user.type(screen.getByLabelText(/from date/i), '2026-12-20')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-10')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    const from = screen.getByLabelText(/from date/i)
    const to = screen.getByLabelText(/to date/i)
    expect(from).toHaveAttribute('aria-invalid', 'true')
    expect(to).toHaveAttribute('aria-invalid', 'true')
    expect(from).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('search-from-error'),
    )
    expect(document.getElementById('search-from-error')).toHaveTextContent(
      /date from must be on or before date to/i,
    )
    expect(document.getElementById('search-to-error')).toHaveTextContent(
      /date from must be on or before date to/i,
    )
    expect(from).toHaveFocus()
  })

  it('associates a price-range error with both price fields', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <SearchFilters onSearch={vi.fn()} onClear={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Filters', exact: true }))
    await user.type(screen.getByLabelText(/min price/i), '900')
    await user.type(screen.getByLabelText(/max price/i), '100')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(screen.getByLabelText(/min price/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.getByLabelText(/min price/i)).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('search-min-price-error'),
    )
    expect(screen.getByLabelText(/max price/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.getByLabelText(/min price/i)).toHaveFocus()
  })

  it('keeps keyword search visible and opens advanced filters for editing after validation', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    renderWithProviders(
      <SearchFilters onSearch={onSearch} onClear={vi.fn()} />,
    )

    const toggle = screen.getByRole('button', { name: 'Filters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'advanced-search-filters')
    expect(screen.getByLabelText('Search events')).toBeInTheDocument()
    expect(screen.getByLabelText('Category')).not.toBeVisible()
    expect(screen.getByRole('button', { name: /^search$/i })).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Category')).toBeVisible()
    const dateFrom = screen.getByLabelText('From date')
    const dateTo = screen.getByLabelText('To date')
    await user.type(dateFrom, '2026-12-20')
    await user.type(dateTo, '2026-12-10')
    await user.click(screen.getByRole('button', { name: /^search$/i }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Date from must be on or before date to.',
    )
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.clear(dateTo)
    await user.type(dateTo, '2026-12-25')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(onSearch).toHaveBeenCalledWith({
      date_from: '2026-12-20',
      date_to: '2026-12-25',
    })
  })
})
