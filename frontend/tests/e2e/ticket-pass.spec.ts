import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  TestContext,
  createEvent,
  loginViaUI,
  openEventDetail,
  registerViaUI,
  runId,
  storedAccessToken,
} from './helpers'

test('a named group pass survives reload and staff sees its cancellation', async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(60_000)
  const context = new TestContext(request)
  const staffContext = await browser.newContext()
  const staff = await staffContext.newPage()
  try {
    const event = await context.trackEvent(await createEvent(request))
    await page.setViewportSize({ width: 390, height: 844 })
    await registerViaUI(page, `pass-${runId().toLowerCase()}@ticketbox.test`)
    context.setUserToken(await storedAccessToken(page))
    await openEventDetail(page, event.name)
    await page.getByLabel('Number of tickets').fill('21')
    await expect(page.getByText('Choose up to 20 tickets.', { exact: true })).toBeVisible()
    const pickerAxe = await new AxeBuilder({ page }).include('[aria-label="Booking panel"]').analyze()
    expect(pickerAxe.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])
    await page.getByLabel('Number of tickets').fill('2')
    await page.getByRole('button', { name: 'Book 2 tickets', exact: true }).click()

    const review = page.getByRole('dialog', { name: 'Confirm booking' })
    const guestName = 'Maya D’Souza'
    const guest = review.getByLabel('Lead attendee full name')
    await expect(guest).toHaveValue('E2E Test User')
    await guest.fill(guestName)
    await review.getByRole('button', { name: 'Book tickets', exact: true }).click()

    const pass = page.getByRole('region', { name: `Ticket pass for ${event.name}` })
    const barcode = pass.getByRole('img', { name: `Ticket for ${event.name}` })
    const reference = /^TBX1:[0-9a-f-]{36}$/
    await expect(barcode).toBeVisible()
    await expect(pass.getByText(reference)).toBeVisible()
    await expect(pass).toContainText(guestName)
    const code = await pass.getByText(reference).innerText()
    await expect(page.getByRole('heading', { name: `Booked 2 tickets for ${event.name}` })).toBeFocused()
    const passAxe = await new AxeBuilder({ page }).analyze()
    expect(passAxe.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])

    await page.getByRole('link', { name: 'My bookings' }).click()
    await page.reload()
    const booked = page.locator('article', { hasText: event.name })
    await booked.getByRole('button', { name: 'Show ticket' }).click()
    await expect(booked.getByText(code)).toBeVisible()
    await expect(booked).toContainText(guestName)

    await loginViaUI(staff, ADMIN_EMAIL, ADMIN_PASSWORD)
    await staff.getByRole('link', { name: 'Admin', exact: true }).click()
    await staff.getByRole('link', { name: 'Verify a ticket' }).click()
    await staff.getByRole('textbox', { name: 'Ticket code' }).fill(code)
    await staff.getByRole('button', { name: 'Check ticket' }).click()
    await expect(staff.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
    await expect(staff.getByText(guestName, { exact: true })).toBeVisible()
    await expect(staff.getByText(event.name, { exact: true })).toBeVisible()
    const staffAxe = await new AxeBuilder({ page: staff }).analyze()
    expect(staffAxe.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])

    await booked.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.getByRole('button', { name: 'Cancel booking', exact: true }).click()
    await expect(booked).toContainText('Cancelled')
    await expect(booked.getByRole('button', { name: 'Show ticket' })).toHaveCount(0)
    await expect(booked.getByRole('img', { name: `Ticket for ${event.name}` })).toHaveCount(0)

    await staff.getByRole('button', { name: 'Check ticket' }).click()
    await expect(staff.getByRole('heading', { name: 'Booking cancelled' })).toBeVisible()
  } finally {
    await staffContext.close()
    await context.cleanup()
  }
})
