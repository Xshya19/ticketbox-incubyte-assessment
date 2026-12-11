import { defineConfig, devices } from '@playwright/test'
import { API_URL, WEB_PORT, WEB_URL } from './tests/e2e/addresses'

const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
  : undefined

/** Run each browser journey against the app's Vite server and local Django API. */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Keep the default fixture setup aligned with CI's single local API.
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    launchOptions,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
    env: { VITE_API_URL: API_URL },
    url: WEB_URL,
    reuseExistingServer: false,
  },
})
