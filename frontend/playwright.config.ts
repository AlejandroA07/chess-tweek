import { defineConfig, devices } from '@playwright/test'

// Browser tests of the built interface (docs/dev/2026-12-14-playwright.md). They run the
// production build with `vite preview` and answer every /api request inside the test, so they
// need no backend, no Lichess account, and no network, on Mac and Windows alike.
// Run `pnpm frontend:build` first; `node scripts/verify.mjs` does.
export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.e2e\.ts$/,
  fullyParallel: true,
  // A stray test.only would skip the rest; the local gate is the definition of done, so never allow it.
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    // Nothing may answer a request outside the test's own /api stub.
    serviceWorkers: 'block',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    // Never attach to another server already on the port: --strictPort then fails loudly instead.
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
