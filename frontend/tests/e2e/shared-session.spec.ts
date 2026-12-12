import { expect, test } from '@playwright/test'
import {
  TestContext,
  bookTicketsOnDetail,
  createEvent,
  openEventDetail,
  registerViaUI,
  runId,
  storedAccessToken,
} from './helpers'

test('another tab drops the previous attendee’s bookings after an account change', async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(60_000)
  const fixture = new TestContext(request)
  const otherTab = await context.newPage()
  try {
    const event = await fixture.trackEvent(await createEvent(request))
    const firstEmail = `first-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, firstEmail)
    fixture.setUserToken(await storedAccessToken(page))
    await openEventDetail(page, event.name)
    await bookTicketsOnDetail(page, event.name, 1)
    await otherTab.goto('/bookings')
    await expect(otherTab.getByRole('heading', { name: event.name })).toBeVisible()

    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(otherTab).toHaveURL(/\/login$/, { timeout: 15_000 })
    await expect(otherTab.getByRole('heading', { name: event.name })).toHaveCount(0)

    const secondEmail = `second-${runId().toLowerCase()}@ticketbox.test`
    await registerViaUI(page, secondEmail)
    await otherTab.getByRole('link', { name: 'My bookings' }).click()
    await expect(otherTab.getByText(secondEmail, { exact: true })).toBeVisible()
    await expect(otherTab.getByRole('heading', { name: event.name })).toHaveCount(0)
    await expect(otherTab.getByRole('heading', { name: 'No bookings yet' })).toBeVisible()
  } finally {
    await otherTab.close()
    await fixture.cleanup()
  }
})
