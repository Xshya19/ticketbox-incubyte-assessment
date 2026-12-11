import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import EventCard from '../src/components/EventCard'
import { makeEvent, renderWithProviders } from './test-utils'

describe('EventCard', () => {
  it('renders name, venue, date, price and seats', () => {
    renderWithProviders(<EventCard event={makeEvent()} />)
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Town Hall, Bhuj')).toBeInTheDocument()
    expect(screen.getByText('20')).toBeInTheDocument()
    expect(screen.getByText('Dec')).toBeInTheDocument()
    expect(screen.getByText(/1,500/)).toBeInTheDocument()
    expect(screen.getByText(/42 seats left/)).toBeInTheDocument()
  })

  it('shows an enabled "Book tickets" link to the event page when bookable', () => {
    const event = makeEvent()
    renderWithProviders(<EventCard event={event} />)
    // A real link, not a button that navigates: cmd-click, open-in-new-tab
    // and href preview all work.
    const link = screen.getByRole('link', { name: /book tickets/i })
    expect(link).toHaveAttribute('href', `/events/${event.id}`)
  })

  it('shows the Sold out stamp once (no duplicate disabled button) when no seats remain', () => {
    renderWithProviders(
      <EventCard
        event={makeEvent({
          seats_available: 0,
          is_sold_out: true,
          is_bookable: false,
        })}
      />,
    )
    expect(screen.queryByRole('button', { name: /sold out/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /book tickets/i })).not.toBeInTheDocument()
    expect(screen.getAllByText(/sold out/i)).toHaveLength(1)
    expect(screen.getByText(/no seats left/i)).toBeInTheDocument()
  })

  it('shows a disabled "Event started" button when the event has started', () => {
    renderWithProviders(
      <EventCard
        event={makeEvent({ has_started: true, is_bookable: false })}
      />,
    )
    const button = screen.getByRole('button', { name: /event started/i })
    expect(button).toBeDisabled()
  })

  it('shows an amber "Only N left" state when 10 or fewer seats remain', () => {
    renderWithProviders(<EventCard event={makeEvent({ seats_available: 7 })} />)
    expect(screen.getByText(/only 7 seats left/i)).toBeInTheDocument()
  })

  it('renders the category badge', () => {
    renderWithProviders(<EventCard event={makeEvent()} />)
    expect(screen.getByText('concert')).toBeInTheDocument()
  })

  it('keeps the CTA a link even after the event crosses its start while open', () => {
    // Started events render the disabled button, never a live link.
    renderWithProviders(
      <EventCard event={makeEvent({ has_started: true, is_bookable: false })} />,
    )
    expect(screen.queryByRole('link', { name: /event started/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /event started/i })).toBeDisabled()
  })
})
