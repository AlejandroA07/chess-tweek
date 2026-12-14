import type { Page } from '@playwright/test'

/** The owner's account as the session endpoint reports it. */
export const OWNER = {
  id: 'owner-id',
  username: 'ChessOwner',
  ratings: { bullet: 1801, blitz: 1765, rapid: 1902, classical: null, correspondence: 2020 },
}

/**
 * Answers every /api request inside the browser: the session as given, and a plain server error
 * for everything else, so each page shows its own "could not be loaded" state without the shell
 * treating it as a lost session. Nothing reaches a backend.
 */
export async function stubApi(page: Page, session: 'connected' | 'disconnected') {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/lichess/session') {
      await route.fulfill({
        json: session === 'connected' ? { connected: true, account: OWNER } : { connected: false, account: null },
      })
      return
    }
    if (path === '/api/health') {
      await route.fulfill({ json: { status: 'ok' } })
      return
    }
    await route.fulfill({ status: 500, json: { error: 'internal' } })
  })
}
