/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig(({ mode }) => {
  // Server-side only: read FUDD_* from the repo-root .env (process.env wins).
  // Nothing here is exposed to the client bundle (only VITE_* would be).
  const env = loadEnv(mode, repoRoot, 'FUDD_')
  const target = process.env.FUDD_API_URL || env.FUDD_API_URL || 'http://localhost:8787'
  const token = process.env.FUDD_API_TOKEN || env.FUDD_API_TOKEN || ''

  const proxy: Record<string, ProxyOptions> = {
    '/api': {
      target,
      changeOrigin: true,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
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
