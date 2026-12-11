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
 * axe-core accessibility gate over the rebuilt surfaces. Zero
 * serious/critical violations are allowed; moderate/minor findings are
 * printed for the audit record but do not fail the build.
 */
async function expectNoSeriousViolations(page: Page, surface: string) {
  const results = await new AxeBuilder({ page }).analyze()
  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  const rest = results.violations.filter(
    (v) => v.impact !== 'serious' && v.impact !== 'critical',
  )
  if (rest.length > 0) {
    console.log(
      `[axe:${surface}] non-blocking violations: ${rest
        .map((v) => `${v.id} (${v.impact}) x${v.nodes.length}`)
        .join(', ')}`,
    )
  }
  expect(
    blocking,
    `${surface} serious/critical axe violations: ${JSON.stringify(
      blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target) })),
      null,
      2,
    )}`,
  ).toEqual([])
}

test('a11y: login page has no serious axe violations', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('heading', { name: 'Log in' }).waitFor()
  await expectNoSeriousViolations(page, 'login')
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
    await expectNoSeriousViolations(page, 'dashboard')

    await openEventDetail(page, event.name)
    await expectNoSeriousViolations(page, 'event detail')

    await page.goto('/bookings')
    await page.waitForTimeout(500)
    await expectNoSeriousViolations(page, 'my bookings')

    await page.goto('/')
    await page.getByRole('button', { name: 'Log out' }).click()
    await page.getByLabel('Email').fill(ADMIN_EMAIL)
    await page.getByLabel('Password').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Log in' }).click()
    await page.getByTestId('event-grid').waitFor()
    await page.goto('/admin')
    await page.waitForTimeout(500)
    await expectNoSeriousViolations(page, 'admin')
  } finally {
    await ctx.cleanup()
  }
})
