import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  TestContext,
  createEvent,
  openEventDetail,
  registerViaUI,
  runId,
  storedAccessToken,
} from './helpers'

/**
 * axe-core accessibility gate over the rebuilt surfaces: zero
 * violations of any impact are allowed (the suite currently reports
 * none at all, including moderate/minor).
 */
async function expectNoViolations(page: Page, surface: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(
    results.violations,
    `${surface} axe violations: ${JSON.stringify(
      results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
      null,
      2,
    )}`,
  ).toEqual([])
}

test('a11y: login page has no serious axe violations', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('heading', { name: 'Log in' }).waitFor()
  await expectNoViolations(page, 'login')
})

test('a11y: dashboard, detail, bookings and admin have no serious violations', async ({
  page,
  request,
}) => {
  const ctx = new TestContext(request)
  try {
    const event = await ctx.trackEvent(await createEvent(request))
    await registerViaUI(page, `e2e-axe-${runId().toLowerCase()}@ticketbox.test`)
    ctx.setUserToken(await storedAccessToken(page))

    await page.getByTestId('event-grid').waitFor()
    // Let the skeleton→content reveal finish: axe measures rendered
    // opacity/blur, and mid-animation frames misreport contrast.
    await page.waitForTimeout(700)
    await expectNoViolations(page, 'dashboard')

    await openEventDetail(page, event.name)
    await page.waitForTimeout(500)
    await expectNoViolations(page, 'event detail')

    await page.goto('/bookings')
    await page.getByRole('heading', { name: 'My bookings' }).waitFor()
    await page.waitForTimeout(500)
    await expectNoViolations(page, 'my bookings')

    await page.goto('/')
    await page.getByRole('button', { name: 'Log out' }).click()
    await page.getByLabel('Email').fill(ADMIN_EMAIL)
    await page.getByLabel('Password').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Log in' }).click()
    await page.getByTestId('event-grid').waitFor()
    await page.goto('/admin')
    await page.getByRole('heading', { name: 'Admin' }).waitFor()
    await page.waitForTimeout(700)
    await expectNoViolations(page, 'admin')
  } finally {
    await ctx.cleanup()
  }
})
