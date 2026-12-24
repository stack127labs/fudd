import { defineConfig } from '@playwright/test'

// Screenshot run for comparing the app with design/web-*.html (not part of test:e2e).
//   SHOTS_API=real  → dev server proxies /api to FUDD_API_URL (default the demo API on :8789)
//   SHOTS_API=mock  → /api answered by e2e/mock-api.ts (default)
const PORT = 5198
const real = process.env.SHOTS_API === 'real'

export default defineConfig({
  testDir: './shots',
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: 'Asia/Kolkata', locale: 'en-IN', deviceScaleFactor: 2 },
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: real
      ? { FUDD_API_URL: process.env.FUDD_API_URL || 'http://localhost:8789' }
      : { FUDD_API_URL: 'http://127.0.0.1:9' },
  },
})
