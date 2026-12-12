import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VerifyTicketPage from '../src/pages/VerifyTicketPage'
import { makeBooking, renderWithProviders } from './test-utils'

vi.mock('../src/api/bookings', () => ({ verifyBooking: vi.fn() }))
import { verifyBooking } from '../src/api/bookings'

const mockedVerifyBooking = vi.mocked(verifyBooking)

describe('VerifyTicketPage', () => {
  it('shows a confirmed ticket as started once its event start time has passed', async () => {
    const user = userEvent.setup()
    mockedVerifyBooking.mockResolvedValue(makeBooking({
      event: {
        ...makeBooking().event,
        date_time: '2020-01-01T12:00:00Z',
      },
    }))
    renderWithProviders(<VerifyTicketPage />)

    await user.type(screen.getByLabelText(/ticket code/i), 'TK-OLD')
    await user.click(screen.getByRole('button', { name: /check ticket/i }))

    expect(await screen.findByRole('heading', { name: 'Event started' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Booking confirmed' })).not.toBeInTheDocument()
  })
})
