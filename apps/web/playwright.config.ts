import { defineConfig, devices } from '@playwright/test'

const PORT = 5199

// End-to-end tests. Every /api request is answered by e2e/mock-api.ts through page.route,
// so these tests never need the real API.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Point the dev proxy at a closed port: nothing should reach it because every /api call is mocked.
    env: { FUDD_API_URL: 'http://127.0.0.1:9', FUDD_API_TOKEN: '' },
  },
})
