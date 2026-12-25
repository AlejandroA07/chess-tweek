import { expect, test } from '@playwright/test'
import { stubApi } from './api'

const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'

test('pasted text becomes a package that is played position by position', async ({ page }) => {
  const progress: (string | null)[] = [null, null]
  await stubApi(page, 'disconnected')
  await page.route('**/api/imports**', (route) => route.fulfill(route.request().method() === 'POST'
    ? { status: 201, json: { id: 7 } }
    : { json: { imports: [] } }))
  await page.route('**/api/imports/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/preview')) {
      return route.fulfill({ json: { games: 0, positions: 2, withSolution: 1, skippedCount: 0, skipped: [] } })
    }
    if (path.endsWith('/moves/0')) {
      progress[0] = 'solved'
      return route.fulfill({ json: { outcome: 'solved', reply: null } })
    }
    if (path.endsWith('/seen')) {
      progress[1] = 'seen'
      return route.fulfill({ status: 204 })
    }
    return route.fulfill({
      json: {
        id: 7, title: 'Mates', createdAt: '2026-12-25T10:00:00Z', games: [],
        positions: progress.map((state, index) => ({
          number: index + 1, fen: BACK_RANK, name: index === 0 ? 'Exercise 1' : null, comment: null,
          solverMoves: index === 0 ? 1 : 0, progress: state,
        })),
      },
    })
  })
  await page.goto('/#/dashboard')
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Imported' }).click()
  await expect(page.getByText('Nothing imported yet.')).toBeVisible()
  await page.getByLabel('Title').fill('Mates')
  await page.getByLabel('PGN or FEN').fill(BACK_RANK)
  await page.getByRole('button', { name: 'Import', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Mates' })).toBeVisible()
  await page.getByRole('link', { name: 'Start' }).click()
  await expect(page.getByRole('heading', { name: 'Exercise 1' })).toBeVisible()
  await page.getByRole('button', { name: /^d1, / }).click()
  await page.getByRole('button', { name: /^d8, / }).click()
  await expect(page.getByText('Solved.')).toBeVisible()
  await page.getByRole('button', { name: 'Next position' }).click()
  await expect(page.getByRole('heading', { name: 'White to move' })).toBeFocused()
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('2 of 2 done: 1 solved, 1 looked at.')).toBeVisible()
})
