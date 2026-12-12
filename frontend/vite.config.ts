import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, '.', '')
  return {
    // In a Vercel build Django serves the SPA routes and the Vercel CDN
    // serves Django's collected /static/ assets.
    base: environment.VITE_ASSET_BASE ?? '/',
    plugins: [react(), tailwindcss()],
    server: { strictPort: true },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/**/*.test.{ts,tsx}'],
    },
  }
})
