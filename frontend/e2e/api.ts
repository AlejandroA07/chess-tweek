import type { Page } from '@playwright/test'

/** The owner's account as the session endpoint reports it. */
export const OWNER = {
  id: 'owner-id',
  username: 'ChessOwner',
  ratings: { bullet: 1801, blitz: 1765, rapid: 1902, classical: null, correspondence: 2020 },
  ratingsCheckedAt: '2026-12-17T12:00:00Z',
}

/** The local profile as the profile endpoint reports it. */
export const PROFILE = { displayName: 'ChessOwner', createdAt: '2026-12-16T09:00:00Z' }

/**
 * Answers every /api request inside the browser: the session as given, the profile (missing until
 * the first start creates it, when asked), and a plain server error for everything else, so each
 * page shows its own "could not be loaded" state without the shell treating it as a lost session.
 * Nothing reaches a backend.
 */
export async function stubApi(
  page: Page,
  session: 'connected' | 'disconnected',
  profile: 'exists' | 'missing' = 'exists',
) {
  let current = profile === 'exists' ? PROFILE : null
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/profile' && route.request().method() === 'POST') {
      const body: unknown = route.request().postDataJSON()
      const name = typeof body === 'object' && body !== null && 'displayName' in body ? body.displayName : null
      current = { ...PROFILE, displayName: String(name) }
      await route.fulfill({ status: 201, json: { profile: current } })
      return
    }
    if (path === '/api/profile') {
      await route.fulfill({ json: { profile: current } })
      return
    }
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
