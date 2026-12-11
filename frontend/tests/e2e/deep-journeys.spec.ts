import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  TEST_PASSWORD,
  TestContext,
  bookTicketsOnDetail,
  createEvent,
  futureEventLocalDate,
  gotoAdminRow,
  getEventSeats,
  loginViaUI,
  openEventDetail,
  registerViaUI,
  runId,
  searchEventCard,
  seatsOnDetail,
  storedAccessToken,
} from './helpers'

/**
 * Deep-journey E2E tests (domain 06): full user/admin journeys plus
 * unhappy paths, against the real running stack — Django runserver on
 * :8000, Vite dev on :5173, and a disposable PostgreSQL database.
 * Tests create unique records and use the API for cleanup. Happy paths
 * assert zero console errors, page errors and failed API requests.
 */

interface ConsoleWatch {
  errors: string[]
  pageErrors: string[]
  failedRequests: string[]
}

function watchConsole(page: Page): ConsoleWatch {
  const watch: ConsoleWatch = { errors: [], pageErrors: [], failedRequests: [] }
  page.on('console', (msg) => {
    if (msg.type() === 'error') watch.errors.push(msg.text())
  })
  page.on('pageerror', (err) => watch.pageErrors.push(String(err)))
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().includes('/api/')) {
      watch.failedRequests.push(`${res.status()} ${res.url()}`)
    }
  })
  return watch
}

function expectCleanConsole(watch: ConsoleWatch) {
  expect(watch.errors, 'console errors').toEqual([])
  expect(watch.pageErrors, 'page errors').toEqual([])
  expect(watch.failedRequests, 'failed API requests').toEqual([])
}

test.beforeEach(({ page }, testInfo) => {
  // The data-backed journeys span multiple screens and API requests.
  page.setDefaultTimeout(15_000)
  testInfo.setTimeout(120_000)
})

/** Register a user through the API and return its access token. */
async function registerViaApi(
  request: APIRequestContext,
  email: string,
): Promise<string> {
  const res = await request.post(`${API_URL}/auth/register`, {
    data: {
      email,
      full_name: 'Deep Journey User',
      password: TEST_PASSWORD,
      password2: TEST_PASSWORD,
    },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return body.access as string
}

async function bookViaApi(
  request: APIRequestContext,
  token: string,
  eventId: string,
  tickets: number,
): Promise<string> {
  const res = await request.post(`${API_URL}/events/${eventId}/book`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { tickets },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  return body.id as string
}

async function cancelBookingViaApi(
  request: APIRequestContext,
  token: string,
  bookingId: string,
) {
  const res = await request.post(
    `${API_URL}/bookings/${bookingId}/cancel`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  expect(res.ok()).toBeTruthy()
}

test('D1. full journey: register → search → book → cancel → rebook freed seats, no console errors', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  const watch = watchConsole(page)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 5 }),
    )
    const email = `deep-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    const card = await searchEventCard(page, event.name)
    await expect(card).toContainText('Only 5 seats left')

    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 3)
    expect(await getEventSeats(request, event.id)).toBe(2)

    await page.getByRole('link', { name: 'My bookings' }).click()
    const booking = page.locator('article', { hasText: event.name })
    await expect(booking).toContainText('Confirmed')
    await booking.getByRole('button', { name: 'Cancel' }).click()
    await page
      .getByRole('button', { name: 'Cancel booking', exact: true })
      .click()
    await expect(booking).toContainText('Cancelled')
    expect(await getEventSeats(request, event.id)).toBe(5)

    // The 3 freed seats are bookable again, in full.
    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 3)
    expect(await getEventSeats(request, event.id)).toBe(2)
    await page.getByRole('link', { name: 'My bookings' }).click()
    const rebooked = page
      .locator('article', { hasText: event.name })
      .filter({ hasText: 'Confirmed' })
    await expect(rebooked.first()).toBeVisible()
    await expect(rebooked.first()).toContainText('3 tickets')

    expectCleanConsole(watch)
  } finally {
    await ctx.cleanup()
  }
})

test('D2. register with a duplicate email shows an error and stays on the page', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  const email = `deep-${runId().toLowerCase()}@ticketbox.test`
  try {
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    // Log out, then try to register the same email again.
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()

    await page.goto('/register')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Full name').fill('Duplicate User')
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
    await page.getByLabel('Confirm password').fill(TEST_PASSWORD)
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByText('This field must be unique.')).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)
    await expect(page.getByTestId('event-grid')).toHaveCount(0)
  } finally {
    await ctx.cleanup()
  }
})

test('D3. register with mismatched passwords shows an error and stays on the page', async ({
  page,
}) => {
  const email = `deep-${runId().toLowerCase()}@ticketbox.test`
  await page.goto('/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Full name').fill('Mismatch User')
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByLabel('Confirm password').fill('Different!Pass-1')
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('alert')).toContainText(
    'Passwords do not match.',
  )
  await expect(page).toHaveURL(/\/register$/)
  await expect(
    page.evaluate(() => localStorage.getItem('ticketbox_access_token')),
  ).resolves.toBeNull()
})

test('D4. register with a weak password shows the field error and stays on the page', async ({
  page,
}) => {
  const email = `deep-${runId().toLowerCase()}@ticketbox.test`
  await page.goto('/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Full name').fill('Weak Password User')
  await page.getByLabel('Password', { exact: true }).fill('123')
  await page.getByLabel('Confirm password').fill('123')
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('alert')).toContainText('Validation failed.')
  await expect(
    page.getByText(
      'Password must be at least 8 characters long and contain at least one letter and one digit.',
    ),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/register$/)
  await expect(
    page.evaluate(() => localStorage.getItem('ticketbox_access_token')),
  ).resolves.toBeNull()
})

test('D5. search with no results → empty state → Clear filters restores the grid', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, {
        date_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }),
    )
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await page.goto('/')
    await page.getByLabel('Search events').fill('ZZZNORESULTSZZZ')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'No events match your search' }),
    ).toBeVisible()
    await expect(page.getByTestId('event-grid')).toHaveCount(0)

    // The EmptyState action is the second "Clear filters" on the page
    // (the search form's own button is the first).
    await page.getByRole('button', { name: 'Clear filters' }).nth(1).click()
    await expect(page.getByTestId('event-grid')).toBeVisible()
    await expect(
      page.getByRole('article', { name: event.name }),
    ).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test('D6. booking with invalid counts via the UI clamps instead of submitting bad values', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 5 }),
    )
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await openEventDetail(page, event.name)
    const countInput = page.getByLabel('Number of tickets')

    // Typing never rewrites the field mid-keystroke; 0 clamps to 1 on blur.
    await countInput.fill('0')
    await expect(countInput).toHaveValue('0')
    await countInput.blur()
    await expect(countInput).toHaveValue('1')
    await expect(
      page.getByRole('button', { name: 'Book 1 ticket', exact: true }),
    ).toBeVisible()

    // Above the seats left warns while typing, then clamps on blur.
    await countInput.fill('999')
    await expect(
      page.getByRole('complementary', { name: 'Booking panel' }).getByText('Only 5 seats left'),
    ).toBeVisible()
    await countInput.blur()
    await expect(countInput).toHaveValue('5')
    await expect(
      page.getByRole('button', { name: 'Book 5 tickets', exact: true }),
    ).toBeVisible()

    // Empty input restores the last committed count on blur.
    await countInput.fill('')
    await countInput.blur()
    await expect(countInput).toHaveValue('5')

    // The stepper cannot go below 1 or above the seats left.
    await countInput.fill('1')
    await expect(
      page.getByRole('button', { name: 'Decrease tickets' }),
    ).toBeDisabled()
    await countInput.fill('5')
    await expect(
      page.getByRole('button', { name: 'Increase tickets' }),
    ).toBeDisabled()

    // No booking was created by any of the invalid inputs.
    const token = await storedAccessToken(page)
    const res = await request.get(`${API_URL}/bookings/me?page_size=50`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    expect(res.ok()).toBeTruthy()
    const body = await res.json()
    expect(body.results).toEqual([])
    expect(await getEventSeats(request, event.id)).toBe(5)
  } finally {
    await ctx.cleanup()
  }
})

test('D7. sold-out event → admin adds seats in a second session → user books, no console errors', async ({
  page,
  browser,
  request,
}) => {
  const ctx = new TestContext(request)
  const watch = watchConsole(page)
  const adminContext = await browser.newContext()
  const adminPage = await adminContext.newPage()
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 0 }),
    )
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    const card = await searchEventCard(page, event.name)
    await expect(card.getByText('Sold out')).toBeVisible()
    await expect(
      card.getByRole('link', { name: /book tickets/i }),
    ).toHaveCount(0)

    // Admin adds seats from a separate session.
    await loginViaUI(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD)
    const row = await gotoAdminRow(adminPage, event.code)
    await row.getByPlaceholder('Seats').fill('4')
    await row.getByRole('button', { name: 'Add seats' }).click()
    await expect(row).toContainText('4/4')

    // The user sees Book re-enabled and can book without a reload
    // of their session (a fresh search refetches the event).
    const cardAfter = await searchEventCard(page, event.name)
    await expect(
      cardAfter.getByRole('link', { name: 'Book tickets' }),
    ).toBeEnabled()
    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 2)
    expect(await getEventSeats(request, event.id)).toBe(2)

    expectCleanConsole(watch)
  } finally {
    await adminContext.close()
    await ctx.cleanup()
  }
})

test('D8. admin create → edit → delete blocked with bookings → delete allowed after cancel', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const suffix = runId()
    const code = `D8-${suffix}`
    const name = `Deep Journey Gala ${suffix}`
    const editedName = `Deep Journey Gala Edited ${suffix}`
    await loginViaUI(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    ctx.setUserToken(await storedAccessToken(page))

    // Create via the UI.
    await page.goto('/admin')
    await page.getByRole('link', { name: 'Add event' }).click()
    await page.getByLabel('Event code').fill(code)
    await page.getByLabel('Event name').fill(name)
    await page.getByLabel('Venue').fill('Deep Test Hall, Bhuj')
    await page.getByLabel('Date and time').fill(futureEventLocalDate())
    await page.getByLabel('Ticket price (₹)').fill('499')
    await page.getByLabel('Seats available').fill('10')
    await page.getByRole('button', { name: 'Create event' }).click()
    await gotoAdminRow(page, code)
    const token = await storedAccessToken(page)
    const lookup = await request.get(
      `${API_URL}/events/search?q=${encodeURIComponent(name)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    const lookupBody = await lookup.json()
    const eventId = lookupBody.results[0].id as string
    await ctx.trackEvent({
      id: eventId,
      code,
      name,
      seats_available: 10,
    })

    // Edit via the UI: rename and reprice.
    const row = page.locator('tr', { hasText: code })
    await row.getByRole('link', { name: 'Edit' }).click()
    await expect(page.getByLabel('Event name')).toHaveValue(name)
    await page.getByLabel('Event name').fill(editedName)
    await page.getByLabel('Ticket price (₹)').fill('799')
    await page.getByRole('button', { name: 'Save changes' }).click()
    const editedRow = await gotoAdminRow(page, code)
    await expect(editedRow).toContainText(editedName)
    await expect(editedRow).toContainText('₹799')

    // A confirmed booking blocks the delete.
    const userToken = await registerViaApi(
      request,
      `deep-${runId().toLowerCase()}@ticketbox.test`,
    )
    const bookingId = await bookViaApi(request, userToken, eventId, 2)
    const rowWithBooking = await gotoAdminRow(page, code)
    await rowWithBooking.getByRole('button', { name: 'Delete' }).click()
    await page
      .getByRole('button', { name: 'Delete event', exact: true })
      .click()
    await expect(page.getByText(
      'This event has confirmed bookings and cannot be deleted.',
    )).toBeVisible()
    // The event survives the blocked delete.
    await expect(page.locator('tr', { hasText: code })).toBeVisible()

    // After the booking is cancelled the same delete succeeds.
    await cancelBookingViaApi(request, userToken, bookingId)
    const rowAfterCancel = page.locator('tr', { hasText: code })
    await rowAfterCancel.getByRole('button', { name: 'Delete' }).click()
    await page
      .getByRole('button', { name: 'Delete event', exact: true })
      .click()
    await expect(
      page.getByText(`Deleted event ${editedName}`),
    ).toBeVisible()
    await expect(page.locator('tr', { hasText: code })).toHaveCount(0)
  } finally {
    await ctx.cleanup()
  }
})

test('D9. admin add-seats rejects invalid input and leaves seats unchanged', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 10 }),
    )
    await loginViaUI(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    ctx.setUserToken(await storedAccessToken(page))

    const row = await gotoAdminRow(page, event.code)
    const input = row.getByPlaceholder('Seats')

    for (const bad of ['0', '-5', '1.5']) {
      await input.fill(bad)
      await row.getByRole('button', { name: 'Add seats' }).click()
      await expect(row.getByRole('alert')).toContainText(
        'Enter a whole number of 1 or more.',
      )
    }
    // Empty input is rejected the same way.
    await input.fill('')
    await row.getByRole('button', { name: 'Add seats' }).click()
    await expect(row.getByRole('alert')).toContainText(
      'Enter a whole number of 1 or more.',
    )

    expect(await getEventSeats(request, event.id)).toBe(10)
    await expect(row).toContainText('10/10')
  } finally {
    await ctx.cleanup()
  }
})

test('D10. expired access token mid-journey is silently refreshed, not a logout', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await openEventDetail(page, event.name)
    expect(await seatsOnDetail(page)).toBe(20)

    // Simulate the access token expiring mid-journey: corrupt it
    // while the refresh token stays valid, then navigate (which
    // fires an API call with the dead access token). The app's
    // design is one silent refresh + retry; the user must stay
    // logged in on the same page.
    await page.evaluate(() =>
      localStorage.setItem('ticketbox_access_token', 'expired-access-token'),
    )
    await page.goto('/bookings')
    // Give the refresh + retry a moment to settle, then assert the
    // session survived instead of landing on /login.
    await page.waitForTimeout(3000)
    expect(page.url()).toContain('/bookings')
    await expect(
      page.getByRole('heading', { name: 'My bookings' }),
    ).toBeVisible()
    await expect(
      page.evaluate(() => localStorage.getItem('ticketbox_access_token')),
    ).resolves.not.toBe('expired-access-token')
  } finally {
    await ctx.cleanup()
  }
})

test('D11. session with dead access AND refresh tokens redirects to login', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await page.evaluate(() => {
      localStorage.setItem('ticketbox_access_token', 'dead-access-token')
      localStorage.setItem('ticketbox_refresh_token', 'dead-refresh-token')
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
    await expect(
      page.evaluate(() => localStorage.getItem('ticketbox_access_token')),
    ).resolves.toBeNull()
  } finally {
    await ctx.cleanup()
  }
})

test('D12. rapid double-click on Confirm creates exactly one booking', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 20 }),
    )
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    const token = await storedAccessToken(page)
    ctx.setUserToken(token)

    await openEventDetail(page, event.name)
    await page.getByLabel('Number of tickets').fill('2')
    await page.getByRole('button', { name: 'Book 2 tickets' }).click()
    const confirm = page.getByRole('button', { name: 'Book tickets', exact: true })
    await expect(confirm).toBeVisible()

    // Hold the booking POST open so the second click lands while
    // the first is still in flight.
    let bookPosts = 0
    await page.route('**/api/events/*/book', async (route) => {
      bookPosts += 1
      await new Promise((r) => setTimeout(r, 2000))
      await route.continue()
    })
    await confirm.click()
    // While the mutation is pending the Confirm button must be
    // disabled, so a second activation cannot fire.
    await expect(confirm).toBeDisabled()
    await confirm.click({ timeout: 1000 }).catch(() => {
      /* disabled button: the click times out, which is the point */
    })
    await page.unrouteAll({ behavior: 'wait' })
    await expect(page.getByTestId('booking-confirmation')).toContainText(
      `Booked 2 tickets for ${event.name}`,
    )

    expect(bookPosts).toBe(1)
    expect(await getEventSeats(request, event.id)).toBe(18)
    const res = await request.get(`${API_URL}/bookings/me?page_size=50`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const body = await res.json()
    const confirmed = (body.results as { status: string }[]).filter(
      (b) => b.status === 'confirmed',
    )
    expect(confirmed).toHaveLength(1)
  } finally {
    await ctx.cleanup()
  }
})

test('D13. back/forward navigation and refresh mid-flow keep the session and the event', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `deep-${runId().toLowerCase()}@ticketbox.test`)
    const token = await storedAccessToken(page)
    ctx.setUserToken(token)

    await openEventDetail(page, event.name)
    expect(await seatsOnDetail(page)).toBe(20)

    // Refresh on the detail page: still logged in, event reloads.
    await page.reload()
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()
    expect(await seatsOnDetail(page)).toBe(20)

    // Back to the dashboard, forward to the detail page again.
    await page.goBack()
    await expect(page.getByTestId('event-grid')).toBeVisible()
    await page.goForward()
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()

    // Open the confirm modal, then refresh: the modal is transient
    // UI state and closes, but the session survives and no booking
    // was created by the abandoned modal.
    await page.getByLabel('Number of tickets').fill('2')
    await page.getByRole('button', { name: 'Book 2 tickets' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Confirm booking' }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('dialog', { name: 'Confirm booking' }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()
    expect(await getEventSeats(request, event.id)).toBe(20)
    const res = await request.get(`${API_URL}/bookings/me?page_size=50`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const body = await res.json()
    expect(body.results).toEqual([])
  } finally {
    await ctx.cleanup()
  }
})

test('D14. mobile 390px: register → search → book, no console errors', async ({
  browser,
  request,
}) => {
  const ctx = new TestContext(request)
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await mobile.newPage()
  const watch = watchConsole(page)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    const email = `deep-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, email)
    ctx.setUserToken(await storedAccessToken(page))

    await expect(page.getByTestId('event-grid')).toBeVisible()
    const filtersToggle = page.getByRole('button', { name: 'Filters', exact: true })
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByLabel('Search events')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
    await filtersToggle.click()
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByLabel('Category')).toBeVisible()
    await expect(page.getByLabel('Venue')).toBeVisible()
    await filtersToggle.click()
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'false')
    const card = await searchEventCard(page, event.name)
    await expect(card).toContainText(event.name)

    await openEventDetail(page, event.name)
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()
    await bookTicketsOnDetail(page, event.name, 2)
    await expect(page.getByTestId('booking-confirmation')).toContainText(
      `Booked 2 tickets for ${event.name}`,
    )
    expect(await getEventSeats(request, event.id)).toBe(18)

    // My Bookings is reachable and shows the booking at 390px.
    await page.getByRole('link', { name: 'My bookings' }).click()
    const booking = page.locator('article', { hasText: event.name })
    await expect(booking).toContainText('Confirmed')

    expectCleanConsole(watch)
  } finally {
    await ctx.cleanup()
    await mobile.close()
  }
})
