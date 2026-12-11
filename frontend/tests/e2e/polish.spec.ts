import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  TestContext,
  adminToken,
  bookTicketsOnDetail,
  createEvent,
  openEventDetail,
  registerViaUI,
  runId,
  searchEventCard,
  storedAccessToken,
} from './helpers'

/**
 * Phase 6 polish checks (Part 2 of the brief) + the §9 manual rows,
 * as scripted browser checks against the real running stack.
 *
 * - Loading skeletons on every data-fetching page
 * - Empty-state copy + actions (dashboard search, My Bookings; the admin
 *   empty state is covered by a Vitest test in AdminPage.test.tsx —
 *   it cannot be shown in the browser against the shared seeded DB)
 * - Error + Retry on the dashboard and My Bookings
 * - Focus-visible ring on every interactive element (dashboard, detail,
 *   login)
 * - Reduced-motion disables the booking confirmation check-draw
 * - QA rows E15 (cancel then re-book), E28 (pagination past the last
 *   page), E35 (unicode/emoji name + search)
 * - Screenshots at 360/768/1280px into .superpowers/sdd/plan/phase6-shots/
 */

const SHOTS = '../.superpowers/sdd/plan/phase6-shots'

async function delayApi(page: Page, pattern: string, ms = 2000) {
  await page.route(pattern, async (route) => {
    await new Promise((r) => setTimeout(r, ms))
    await route.continue()
  })
}

/** Tab through the page; return every element that never shows a ring. */
async function tabWalkWithoutRing(page: Page): Promise<string[]> {
  // Start from the top of the page: blur whatever holds focus so the
  // first Tab lands on the first tabbable element.
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo(0, 0)
  })
  // One element can appear on several consecutive Tab stops (a date
  // input has one stop per segment, and the ring flickers between them),
  // so an element only fails if NO stop ever showed a ring on it.
  const seen = new Map<string, boolean>()
  const order: string[] = []
  // 200 stops: the dashboard holds dozens of tabbables (a card per
  // event, each with its own stops) and the walk must reach the last
  // one; it ends early on wrap-around or on reaching <body> instead.
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      // Per-element identity: the element's index in document order.
      // Keying by tag/id/label collapses distinct elements that share
      // a label (e.g. every dashboard card's "Book tickets" button,
      // all with no id), letting one ringed instance mask a ring-less
      // twin.
      const index = Array.prototype.indexOf.call(
        document.querySelectorAll('*'),
        el,
      )
      const cs = getComputedStyle(el)
      const label =
        el.getAttribute('aria-label') ||
        el.textContent?.trim().slice(0, 40) ||
        el.tagName
      return {
        key: `#${index} ${el.tagName}#${el.id} "${label}"`,
        boxShadow: cs.boxShadow,
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
      }
    })
    if (!info) break
    // Tab wraps to the first element after the last one: a full cycle
    // means every element has been visited.
    if (seen.has(info.key) && order[0] === info.key) break
    const hasRing =
      info.boxShadow !== 'none' ||
      (info.outlineStyle !== 'none' && info.outlineWidth !== '0px')
    if (!seen.has(info.key)) order.push(info.key)
    seen.set(info.key, (seen.get(info.key) ?? false) || hasRing)
  }
  return order.filter((key) => !seen.get(key))
}

test('polish: dashboard, detail, My Bookings and Admin show a skeleton while loading', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    const email = `e2e-${runId().toLowerCase()}@ticketbox.test`

    // Dashboard: delay the events fetch, register, skeleton then grid.
    await delayApi(page, 'http://localhost:8000/api/events*')
    await page.goto('/register')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Full name').fill('E2E Test User')
    await page.getByLabel('Password', { exact: true }).fill('Str0ng!Pass-2026')
    await page.getByLabel('Confirm password').fill('Str0ng!Pass-2026')
    await page.getByRole('button', { name: 'Create account' }).click()
    const skeleton = page.getByTestId('event-grid-skeleton')
    await expect(skeleton).toBeVisible()
    await expect(skeleton).toHaveAttribute('role', 'status')
    await expect(skeleton).toHaveAttribute('aria-live', 'polite')
    const shape = skeleton.locator('div').first()
    await expect(shape).toHaveAttribute('aria-hidden', 'true')
    await expect(shape).toHaveCSS('animation-name', 'pulse')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(shape).toHaveCSS('animation-name', 'none')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(page.getByTestId('event-grid')).toBeVisible()
    ctx.setUserToken(await storedAccessToken(page))
    await page.unrouteAll({ behavior: 'wait' })

    // Detail: delay the single-event fetch.
    await delayApi(page, 'http://localhost:8000/api/events/*')
    await page.goto(`/events/${event.id}`)
    await expect(page.getByTestId('event-grid-skeleton')).toBeVisible()
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })

    // My Bookings: delay the bookings fetch.
    await delayApi(page, 'http://localhost:8000/api/bookings/me*')
    await page.goto('/bookings')
    await expect(page.getByTestId('event-grid-skeleton')).toBeVisible()
    await expect(page.getByText('You have no bookings yet.')).toBeVisible()
    await page.unrouteAll({ behavior: 'wait' })

    // Admin: delay the events fetch (fresh admin session).
    await page.goto('/login')
    await page.getByLabel('Email').fill(ADMIN_EMAIL)
    await page.getByLabel('Password').fill(ADMIN_PASSWORD)
    await delayApi(page, 'http://localhost:8000/api/events*')
    await page.getByRole('button', { name: 'Log in' }).click()
    // Wait for the admin login to complete (dashboard loads, delayed
    // 2 s by the route above) BEFORE navigating to /admin: going there
    // while the login POST is still in flight would hit AdminRoute as
    // the regular test user and redirect back to the dashboard.
    await expect(page.getByTestId('event-grid')).toBeVisible()
    await page.goto('/admin')
    await expect(page.getByTestId('event-grid-skeleton')).toBeVisible()
    // The content assertion gets a generous timeout: the fetch is
    // artificially delayed 2 s and the suite runs tests in parallel.
    await expect(
      page.getByRole('heading', { name: 'Admin' }),
    ).toBeVisible({ timeout: 15000 })
  } finally {
    await ctx.cleanup()
  }
})

test('polish: no-results search shows empty-state copy and Clear filters restores the grid', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    await page.getByLabel('Search events').fill('ZZZNORESULTSZZZ')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'No events match your search' }),
    ).toBeVisible()
    await expect(
      page.getByText(
        'No events match your search. Try widening the dates or clearing the price filter.',
      ),
    ).toBeVisible()
    // The EmptyState action is the second "Clear filters" on the page
    // (the search form's own button is the first).
    await page.getByRole('button', { name: 'Clear filters' }).nth(1).click()
    await expect(page.getByTestId('event-grid')).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test('polish: My Bookings empty state shows copy and Browse events action', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    await page.goto('/bookings')
    await expect(page.getByText('You have no bookings yet.')).toBeVisible()
    await expect(
      page.getByText(
        "You haven't booked any tickets yet. Browse events and grab a seat.",
      ),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Browse events' }).click()
    await expect(page.getByTestId('event-grid')).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test('polish: dashboard API failure shows an error with a working Retry', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    let fail = true
    await page.route('http://localhost:8000/api/events*', async (route) => {
      if (fail) await route.abort()
      else await route.continue()
    })
    await page.reload()
    await expect(page.getByText("Couldn't load events.")).toBeVisible()
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByTestId('event-grid')).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test('polish: My Bookings API failure shows an error with a working Retry', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    let fail = true
    await page.route('http://localhost:8000/api/bookings/me*', async (route) => {
      if (fail) await route.abort()
      else await route.continue()
    })
    await page.goto('/bookings')
    await expect(page.getByText("Couldn't load your bookings.")).toBeVisible()
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('You have no bookings yet.')).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test('polish: every interactive element shows a visible focus ring (dashboard, detail, login)', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    const dashboardBad = await tabWalkWithoutRing(page)
    expect(dashboardBad, 'dashboard elements without a focus ring').toEqual(
      [],
    )

    await openEventDetail(page, event.name)
    const detailBad = await tabWalkWithoutRing(page)
    expect(detailBad, 'detail elements without a focus ring').toEqual([])

    // Logged in, so /login would redirect away — log out first via
    // the header, then walk the login page.
    await page.goto('/')
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
    const loginBad = await tabWalkWithoutRing(page)
    expect(loginBad, 'login elements without a focus ring').toEqual([])
  } finally {
    await ctx.cleanup()
  }
})

test('polish: reduced motion disables the booking confirmation check-draw', async ({
  browser,
  request,
}) => {
  const ctx = new TestContext(request)
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    expect(
      await page.evaluate(() =>
        window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      ),
    ).toBe(true)

    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 1)
    const style = await page.evaluate(() => {
      const circle = document.querySelector(
        '.booking-check-circle',
      ) as SVGCircleElement | null
      if (!circle) return null
      const cs = getComputedStyle(circle)
      return { animationName: cs.animationName, dashoffset: cs.strokeDashoffset }
    })
    expect(style).not.toBeNull()
    expect(style!.animationName).toBe('none')
    expect(style!.dashoffset).toBe('0px')
  } finally {
    await ctx.cleanup()
    await context.close()
  }
})

test('QA E15: cancel a booking, then re-book the freed seats', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(
      await createEvent(request, { seats_available: 5 }),
    )
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 3)

    await page.getByRole('link', { name: 'My bookings' }).click()
    const booking = page.locator('article', { hasText: event.name })
    await booking.getByRole('button', { name: 'Cancel' }).click()
    await page
      .getByRole('button', { name: 'Cancel booking', exact: true })
      .click()
    await expect(booking).toContainText('Cancelled')

    // The 3 freed seats are bookable again.
    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 3)
    await page.getByRole('link', { name: 'My bookings' }).click()
    const rebooked = page
      .locator('article', { hasText: event.name })
      .filter({ hasText: 'Confirmed' })
    await expect(rebooked.first()).toBeVisible()
  } finally {
    await ctx.cleanup()
  }
})

test(
  'QA E28: pagination beyond the last page returns empty results with the correct count',
  async ({ request }) => {
  const token = await adminToken(request)
  const first = await request.get(`${API_URL}/events?page=1&page_size=10`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(first.status()).toBe(200)
  const firstBody = await first.json()
  const beyond = await request.get(
    `${API_URL}/events?page=200&page_size=10`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  expect(beyond.status()).toBe(200)
  const body = await beyond.json()
  expect(body.results).toEqual([])
  expect(body.count).toBe(firstBody.count)
  expect(body.count).toBeGreaterThan(0)
})

test('QA E35: unicode/emoji event name is stored and searchable', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const suffix = runId()
    const name = `🎭 Ünïcode Café ☕ ${suffix}`
    const event = await ctx.trackEvent(
      await createEvent(request, { name }),
    )
    expect(event.name).toBe(name)
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))
    const card = await searchEventCard(page, name)
    await expect(card).toContainText('🎭 Ünïcode Café ☕')
  } finally {
    await ctx.cleanup()
  }
})

test('polish: screenshots at 360/768/1280px', async ({ page, request }) => {
  const ctx = new TestContext(request)
  try {
    mkdirSync(SHOTS, { recursive: true })
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `e2e-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await expect(page.getByTestId('event-grid')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/dashboard-${width}.png` })
    }
    await page.setViewportSize({ width: 360, height: 900 })
    await page.goto(`/events/${event.id}`)
    await expect(
      page.getByRole('heading', { name: event.name, exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/detail-360.png` })
    await page.goto('/')
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/login-360.png` })
  } finally {
    await ctx.cleanup()
  }
})
