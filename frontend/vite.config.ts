import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { APP_ORIGIN, proxiedOrigin } from './devProxy.ts'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: APP_ORIGIN,
        // The app refuses any Host but its own address, so the forwarded request names it.
        changeOrigin: true,
        // Runs before each request is forwarded; returning nothing lets it through.
        bypass: (request: { headers: { origin?: string } }) => {
          const origin = proxiedOrigin(request.headers.origin)
          if (origin !== undefined) request.headers.origin = origin
        },
      },
    },
  },
  // The browser tests serve the build with `vite preview`, which would otherwise forward /api to
  // the real local app like the development server does. They answer /api themselves.
  preview: {
    proxy: {},
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Above the 10 s wait in setup.ts, so a slow page fails on its own message, not the test limit.
    testTimeout: 30_000,
  },
})
