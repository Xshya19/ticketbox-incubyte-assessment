import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import RouteErrorBoundary from '../src/components/RouteErrorBoundary'

function renderBoundary(ui: React.ReactElement) {
  // The boundary renders a router Link, so it lives inside a Router —
  // matching how App mounts it.
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

let shouldThrow = false

function FlakyChild() {
  if (shouldThrow) throw new Error('chunk failed to load')
  return <p>Recovered content</p>
}

describe('RouteErrorBoundary', () => {
  beforeEach(() => {
    shouldThrow = true
    // React logs caught render errors; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a friendly recovery panel instead of a blank page when a lazy chunk fails', () => {
    renderBoundary(
      <RouteErrorBoundary>
        <FlakyChild />
      </RouteErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      /couldn’t load this page/i,
    )
    expect(
      screen.getByRole('button', { name: /try again/i }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Recovered content')).not.toBeInTheDocument()
  })

  it('retries rendering the route when Try again is clicked', async () => {
    const user = userEvent.setup()
    renderBoundary(
      <RouteErrorBoundary>
        <FlakyChild />
      </RouteErrorBoundary>,
    )
    shouldThrow = false
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(screen.getByText('Recovered content')).toBeInTheDocument()
  })

  it('recovers automatically when the route (resetKey) changes', () => {
    const { rerender } = renderBoundary(
      <RouteErrorBoundary resetKey="/admin">
        <FlakyChild />
      </RouteErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()
    shouldThrow = false
    rerender(
      <MemoryRouter>
        <RouteErrorBoundary resetKey="/">
          <FlakyChild />
        </RouteErrorBoundary>
      </MemoryRouter>,
    )
    expect(screen.getByText('Recovered content')).toBeInTheDocument()
  })
})
