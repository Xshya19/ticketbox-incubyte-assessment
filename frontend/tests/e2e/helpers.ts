import type { APIRequestContext, Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { API_URL } from './addresses'

export { API_URL } from './addresses'

/**
 * Shared helpers for the TicketBox E2E suite (Phase 6).
 *
 * Tests create users and events with run-unique identifiers. Cleanup
 * cancels bookings and deletes temporary events. Use a disposable
 * database because temporary accounts are kept for the duration of the run.
 * Setup goes through the API and the behavior under test through the UI.
 */

export const ADMIN_EMAIL = 'admin@ticketbox.dev'
export const ADMIN_PASSWORD = 'Admin@123'
export const TEST_PASSWORD = 'Str0ng!Pass-2026'
const AUTH_NAVIGATION_TIMEOUT = 15_000

function futureEventDate(): Date {
  return new Date(Date.now() + 30 * 86_400_000)
}

export function futureEventLocalDate(): string {
  const date = futureEventDate()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
}

/** Short run-unique suffix, safe in emails, event names and codes. */
export function runId(): string {
  return (
    Date.now().toString(36).toUpperCase() +
    Math.random().toString(36).slice(2, 6).toUpperCase()
  )
}

export interface CreatedEvent {
  id: string
  code: string
  name: string
  seats_available: number
}

let cachedAdminToken: Promise<string> | null = null

export function adminToken(request: APIRequestContext): Promise<string> {
  // One admin login per suite process: the login endpoint is rate
  // throttled per (IP, email), and re-logging-in per helper call trips it.
  cachedAdminToken ??= (async () => {
    const res = await request.post(`${API_URL}/auth/login`, {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    })
    expect(res.ok()).toBeTruthy()
    const body = await res.json()
    return body.access as string
  })()
  return cachedAdminToken
}

export async function createEvent(
  request: APIRequestContext,
  overrides: Partial<{
    code: string
    name: string
    venue: string
    category: string
    date_time: string
    ticket_price: string
    seats_available: number
  }> = {},
): Promise<CreatedEvent> {
  const token = await adminToken(request)
  const suffix = runId()
  const res = await request.post(`${API_URL}/events`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      code: overrides.code ?? `E2E-${suffix}`,
      name: overrides.name ?? `E2E Gala ${suffix}`,
      venue: overrides.venue ?? 'E2E Test Hall, Bhuj',
      category: overrides.category ?? 'concert',
      date_time: overrides.date_time ?? futureEventDate().toISOString(),
      ticket_price: overrides.ticket_price ?? '250.00',
      seats_available: overrides.seats_available ?? 20,
    },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return body as CreatedEvent
}

export async function deleteEvent(
  request: APIRequestContext,
  id: string,
): Promise<void> {
  const token = await adminToken(request)
  await request.delete(`${API_URL}/events/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function cancelAllMyBookings(
  request: APIRequestContext,
  userToken: string,
): Promise<void> {
  const res = await request.get(`${API_URL}/bookings/me?page_size=50`, {
    headers: { Authorization: `Bearer ${userToken}` },
  })
  if (!res.ok()) return
  const body = await res.json()
  for (const booking of body.results as Array<{
    id: string
    status: string
  }>) {
    if (booking.status === 'confirmed') {
      await request.post(`${API_URL}/bookings/${booking.id}/cancel`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    }
  }
}

export async function getEventSeats(
  request: APIRequestContext,
  id: string,
): Promise<number> {
  const token = await adminToken(request)
  const res = await request.get(`${API_URL}/events/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return body.seats_available as number
}

/** Per-test cleanup tracker: created events + the test user's token. */
export class TestContext {
  private eventIds: string[] = []
  private userToken: string | null = null

  constructor(private request: APIRequestContext) {}

  async trackEvent(event: CreatedEvent): Promise<CreatedEvent> {
    this.eventIds.push(event.id)
    return event
  }

  setUserToken(token: string | null) {
    this.userToken = token
  }

  async cleanup(): Promise<void> {
    if (this.userToken) {
      await cancelAllMyBookings(this.request, this.userToken)
    }
    for (const id of this.eventIds) {
      await deleteEvent(this.request, id)
    }
  }
}

export async function registerViaUI(
  page: Page,
  email: string,
): Promise<void> {
  await page.goto('/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Full name').fill('E2E Test User')
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByLabel('Confirm password').fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByTestId('event-grid')).toBeVisible({ timeout: AUTH_NAVIGATION_TIMEOUT })
}

export async function loginViaUI(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByTestId('event-grid')).toBeVisible({ timeout: AUTH_NAVIGATION_TIMEOUT })
}

/** The test user's access token, as stored by the app after UI login. */
export async function storedAccessToken(page: Page): Promise<string | null> {
  return page.evaluate(() =>
    localStorage.getItem('ticketbox_access_token'),
  )
}

/** Search the dashboard for an event name and return its card. */
export async function searchEventCard(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Search events').fill(name)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const card = page.getByRole('article', { name })
  await expect(card).toBeVisible()
  return card
}

/** Open an event's detail page from its dashboard card. */
export async function openEventDetail(page: Page, name: string) {
  const card = await searchEventCard(page, name)
  await card.getByRole('link', { name: 'Book tickets' }).click()
  await expect(
    page.getByRole('heading', { name, exact: true }),
  ).toBeVisible()
}

/** On the detail page, pick `count` tickets and confirm the booking. */
export async function bookTicketsOnDetail(
  page: Page,
  name: string,
  count: number,
) {
  await page.getByLabel('Number of tickets').fill(String(count))
  await page
    .getByRole('button', {
      name: `Book ${count} ${count === 1 ? 'ticket' : 'tickets'}`,
    })
    .click()
  await page.getByRole('button', { name: 'Book tickets', exact: true }).click()
  await expect(page.getByTestId('booking-confirmation')).toContainText(
    `Booked ${count} ${count === 1 ? 'ticket' : 'tickets'} for ${name}`,
  )
}

/**
 * Go to the admin table page that contains a row (events are paginated
 * 10 per page, date-ordered — a freshly created event is not always on
 * page 1 once the disposable DB accumulates fixtures).
 */
export async function gotoAdminRow(page: Page, code: string) {
  await page.goto('/admin')
  const table = page.getByRole('table')
  await expect(table).toBeVisible()
  const row = table.getByRole('row').filter({ has: page.getByText(code, { exact: true }) })
  const next = page.getByRole('button', { name: 'Next page', exact: true })
  for (let current = 1; !(await row.isVisible()); current++) {
    if (!(await next.isVisible()) || await next.isDisabled()) break
    await next.click()
    await expect(page.getByRole('button', { name: `Page ${current + 1}`, exact: true }))
      .toHaveAttribute('aria-current', 'page')
    await expect(table).toBeVisible()
  }
  await expect(row).toBeVisible()
  return row
}

/** Seats shown on the detail page ("20 seats left" / "Only 3 seats left"). */
export async function seatsOnDetail(page: Page): Promise<number> {
  // Match the seats <span> itself, not the whole page text: the price
  // ("₹250.00") sits directly before it, so a page-wide regex would
  // swallow the price digits into the seat count.
  const seats = page.getByText(/^\d+ seats left$|^Only \d+ seats left$/).first()
  await expect(seats).toBeVisible()
  const text = (await seats.innerText()).trim()
  const match = text.match(/(\d+)/)
  expect(match).not.toBeNull()
  return Number(match![1])
}
