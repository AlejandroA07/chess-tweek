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
        // Runs before each request is forwarded; returning nothing lets it through.
        bypass: (request: { headers: { origin?: string } }) => {
          const origin = proxiedOrigin(request.headers.origin)
          if (origin !== undefined) request.headers.origin = origin
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
