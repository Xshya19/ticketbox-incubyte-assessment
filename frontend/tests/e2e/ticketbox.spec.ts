import { expect, test } from '@playwright/test'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  TestContext,
  bookTicketsOnDetail,
  createEvent,
  futureEventLocalDate,
  getEventSeats,
  gotoAdminRow,
  loginViaUI,
  openEventDetail,
  registerViaUI,
  runId,
  searchEventCard,
  seatsOnDetail,
  storedAccessToken,
} from './helpers'

/**
 * TicketBox end-to-end smoke tests (Phase 6, §7.3): six scenarios
 * against the real running stack — Django runserver on :8000, Vite dev
 * on :5173 and a disposable PostgreSQL database. Each test creates
 * its own users and events and cleans up through the public API.
 */

test('1. register → browse events → open detail → book 2 tickets → see booking in My Bookings', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    const email = `e2e-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    // Browse: the dashboard lists the seeded demo events.
    await expect(page.getByTestId('event-grid')).toBeVisible()
    await expect(page.getByRole('article').first()).toBeVisible()

    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 2)

    await page.getByRole('link', { name: 'My bookings' }).click()
    // BookingCard has no aria-label, so locate the booking row by text.
    const booking = page.locator('article', { hasText: event.name })
    await expect(booking).toBeVisible()
    await expect(booking).toContainText('Confirmed')
    await expect(booking).toContainText('2 tickets')
  } finally {
    await ctx.cleanup()
  }
})

test('2. book → cancel → seats restored on event', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    const email = `e2e-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    await openEventDetail(page, event.name)
    const seatsBefore = await seatsOnDetail(page)
    expect(seatsBefore).toBe(20)
    await bookTicketsOnDetail(page, event.name, 2)
    expect(await getEventSeats(request, event.id)).toBe(18)

    await page.getByRole('link', { name: 'My bookings' }).click()
    const booking = page.locator('article', { hasText: event.name })
    await expect(booking).toBeVisible()
    await booking.getByRole('button', { name: 'Cancel' }).click()
    await page
      .getByRole('button', { name: 'Cancel booking', exact: true })
      .click()
    await expect(booking).toContainText('Cancelled')

    await page.goto(`/events/${event.id}`)
    expect(await seatsOnDetail(page)).toBe(20)
    expect(await getEventSeats(request, event.id)).toBe(20)
  } finally {
    await ctx.cleanup()
  }
})

test('3. search by name returns the right event', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    const email = `e2e-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    const card = await searchEventCard(page, event.name)
    await expect(card).toContainText(event.name)
    // A seeded event must not leak into the filtered results. Its name
    // comes from the unfiltered API list, not a hard-coded seed name,
    // so renaming a seed event cannot break this test.
    const token = await storedAccessToken(page)
    const listRes = await request.get(
      `${API_URL}/events?page=1&page_size=50`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    expect(listRes.ok()).toBeTruthy()
    const listBody = await listRes.json()
    const seededName = (listBody.results as { name: string }[])
      .map((result) => result.name)
      .find((name) => name !== event.name)
    expect(seededName).toBeTruthy()
    await expect(
      page.getByRole('article', { name: seededName! }),
    ).toHaveCount(0)
  } finally {
    await ctx.cleanup()
  }
})

test('4. admin creates event → appears on dashboard', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const suffix = runId()
    const code = `ADM-${suffix}`
    const name = `Admin Gala ${suffix}`
    await loginViaUI(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    await page.goto('/admin')
    await page.getByRole('link', { name: 'Add event' }).click()
    await page.getByLabel('Event code').fill(code)
    await page.getByLabel('Event name').fill(name)
    await page.getByLabel('Venue').fill('Admin Test Hall, Bhuj')
    await page.getByLabel('Date and time').fill(futureEventLocalDate())
    await page.getByLabel('Ticket price (₹)').fill('499')
    await page.getByLabel('Seats available').fill('30')
    await page.getByRole('button', { name: 'Create event' }).click()
    await expect(page).toHaveURL(/\/admin$/)
    await gotoAdminRow(page, code)

    // The new event is findable on the dashboard.
    const card = await searchEventCard(page, name)
    await expect(card).toContainText('30 seats left')

    // Track it for cleanup: look the id up via the API by code.
    const token = await storedAccessToken(page)
    ctx.setUserToken(token)
    const res = await request.get(
      `${API_URL}/events/search?q=${encodeURIComponent(name)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    const body = await res.json()
    await ctx.trackEvent(body.results[0])
  } finally {
    await ctx.cleanup()
  }
})

test('5. admin adds seats to sold-out event → Book re-enables', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 0 }),
    )
    await loginViaUI(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    ctx.setUserToken(await storedAccessToken(page))

    // Sold out on the dashboard first.
    const soldOutCard = await searchEventCard(page, event.name)
    await expect(soldOutCard.getByText('Sold out')).toBeVisible()
    await expect(
      soldOutCard.getByRole('link', { name: /book tickets/i }),
    ).toHaveCount(0)

    // Admin adds 5 seats from the admin table.
    const row = await gotoAdminRow(page, event.code)
    await row.getByPlaceholder('Seats').fill('5')
    await row.getByRole('button', { name: 'Add seats' }).click()
    await expect(row).toContainText('5/5')

    // Book is back on the dashboard.
    const card = await searchEventCard(page, event.name)
    await expect(
      card.getByRole('link', { name: 'Book tickets' }),
    ).toBeEnabled()
  } finally {
    await ctx.cleanup()
  }
})

test('6. sold-out event shows the Sold out stamp and no book action', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 0 }),
    )
    const email = `e2e-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    const card = await searchEventCard(page, event.name)
    await expect(card.getByText('Sold out')).toBeVisible()
    await expect(card.getByRole('link', { name: /book tickets/i })).toHaveCount(0)
    await expect(card).toContainText('No seats left')
  } finally {
    await ctx.cleanup()
  }
})
