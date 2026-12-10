import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import EventCard from '../src/components/EventCard'
import { makeEvent, renderWithProviders } from './test-utils'

describe('EventCard', () => {
  it('renders name, venue, date, price and seats', () => {
    renderWithProviders(<EventCard event={makeEvent()} />)
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Town Hall, Bhuj')).toBeInTheDocument()
    expect(screen.getByText('20')).toBeInTheDocument()
    expect(screen.getByText('DEC')).toBeInTheDocument()
    expect(screen.getByText(/1,500/)).toBeInTheDocument()
    expect(screen.getByText(/42 seats left/)).toBeInTheDocument()
  })

  it('shows an enabled "Book tickets" button when the event is bookable', () => {
    renderWithProviders(<EventCard event={makeEvent()} />)
    const button = screen.getByRole('button', { name: /book tickets/i })
    expect(button).toBeEnabled()
  })

  it('shows a disabled "Sold out" button when no seats remain', () => {
    renderWithProviders(
      <EventCard
        event={makeEvent({
          seats_available: 0,
          is_sold_out: true,
          is_bookable: false,
        })}
      />,
    )
    const button = screen.getByRole('button', { name: /sold out/i })
    expect(button).toBeDisabled()
    // Ribbon + button both carry the sold-out label (text + ribbon, not
    // colour alone).
    expect(screen.getAllByText(/sold out/i)).toHaveLength(2)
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
    expect(screen.getByText(/only 7 left/i)).toBeInTheDocument()
  })

  it('renders the category badge', () => {
    renderWithProviders(<EventCard event={makeEvent()} />)
    expect(screen.getByText('concert')).toBeInTheDocument()
  })

  it('calls onBook when the Book button is clicked', () => {
    const onBook = vi.fn()
    renderWithProviders(<EventCard event={makeEvent()} onBook={onBook} />)
    screen.getByRole('button', { name: /book tickets/i }).click()
    expect(onBook).toHaveBeenCalledWith(makeEvent())
  })
})
