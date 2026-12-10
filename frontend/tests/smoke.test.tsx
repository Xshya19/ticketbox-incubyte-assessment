import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'

/** Scaffold smoke test: the starter page renders. Real component tests
    (EventCard, TicketPicker, ...) land with their features in Phases 4–5. */
describe('App scaffold', () => {
  it('renders the TicketBox heading', () => {
    render(<App />)
    expect(
      screen.getByRole('heading', { name: 'TicketBox' }),
    ).toBeInTheDocument()
  })
})
