/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig(({ mode }) => {
  // Server-side only: read FUDD_API_URL from the repo-root .env (process.env wins).
  // Nothing here is exposed to the client bundle (only VITE_* would be).
  const env = loadEnv(mode, repoRoot, 'FUDD_')
  const target = process.env.FUDD_API_URL || env.FUDD_API_URL || 'http://localhost:8787'

  // Only forwards /api; no credentials are added here. The browser signs in on its own screen and
  // the server's HttpOnly session cookie comes back through the dev server, so it belongs to the
  // page's own origin and is sent with every later /api request.
  const proxy: Record<string, ProxyOptions> = {
    '/api': { target, changeOrigin: true },
  }

  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
    build: { outDir: 'dist', emptyOutDir: true },
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  }
})
