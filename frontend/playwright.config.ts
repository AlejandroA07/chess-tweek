import { defineConfig, devices } from '@playwright/test'

// Browser tests of the built interface (docs/dev/2026-12-14-playwright.md). They run the
// production build with `vite preview` and answer every /api request inside the test, so they
// need no backend, no Lichess account, and no network, on Mac and Windows alike.
// Run `pnpm frontend:build` first; `node scripts/verify.mjs` does.
// True on GitHub Actions. Read without Node's type package, which the project does not install.
const ci = Boolean((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CI)

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.e2e\.ts$/,
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !ci,
    timeout: 60_000,
  },
})
