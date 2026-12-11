import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchFilters from '../src/components/SearchFilters'
import { renderWithProviders } from './test-utils'

describe('SearchFilters', () => {
  it('submits the filter payload on Search', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    renderWithProviders(
      <SearchFilters onSearch={onSearch} onClear={vi.fn()} />,
    )
    await user.type(screen.getByLabelText(/search events/i), 'rock')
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
    await user.type(screen.getByLabelText(/from date/i), '2026-12-20')
    await user.type(screen.getByLabelText(/to date/i), '2026-12-10')
    await user.click(screen.getByRole('button', { name: /^search$/i }))
    expect(
      screen.getByText(/date from must be on or before date to/i),
    ).toBeInTheDocument()
    expect(onSearch).not.toHaveBeenCalled()
  })
})
