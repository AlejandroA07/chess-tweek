import { expect, test, type Page } from '@playwright/test'
import { stubApi } from './api'

const BASE = '**/api/training/woodpecker'
const FEN = 'r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1'

/** A Mixed set of two puzzles; the page's own requests move it on, as the server would. */
async function stubWoodpecker(page: Page) {
  const state = { made: false, done: 0, solved: 0, points: 0, played: 0 }
  const overview = () => ({
    low: 1400, high: 1450, library: 'ready',
    kinds: ['mixed', 'middlegame', 'opening'].map((kind) => ({
      kind,
      earlier: [],
      current: kind !== 'mixed' || !state.made ? null : {
        id: 3, low: 1400, high: 1450, size: 2, createdAt: '2026-12-26T10:00:00Z', ratingChanged: false,
        status: state.done === 2 ? 'resting' : 'solving',
        cycles: [{
          number: 1, targetDays: 28, targetMillis: null, startedAt: '2026-12-26T10:00:00Z',
          finishedAt: state.done === 2 ? '2026-12-29T10:00:00Z' : null, days: 3, done: state.done,
          solved: state.solved, points: state.points, maxPoints: 2 * state.done, elapsedMillis: 65_000,
        }],
      },
    })),
  })
  const result = (points: number, remainingMoves: string[]) => ({
    remainingMoves, points, maxPoints: 2, elapsedMillis: 4_000, rating: 1420, themes: ['fork'],
    gameUrl: 'https://lichess.org/abcdefgh', cycleOver: state.done === 2,
  })
  await page.route(BASE, (route) => route.fulfill({ json: overview() }))
  await page.route(`${BASE}/mixed/sets`, (route) => {
    state.made = true
    return route.fulfill({ json: overview() })
  })
  await page.route(`${BASE}/sets/3/attempts`, (route) => {
    state.played = 0
    return route.fulfill({
      status: 201,
      json: { attemptId: 7 + state.done, positionFen: FEN, setupMove: 'g7g8', cycle: 1, position: state.done + 1, size: 2 },
    })
  })
  await page.route(`${BASE}/attempts/*/clock`, (route) => route.fulfill({ status: 204 }))
  await page.route(`${BASE}/attempts/*/moves`, (route) => {
    const { move } = route.request().postDataJSON() as { move: string }
    const expected = state.played === 0 ? 'd2d8' : 'd1d8'
    if (move !== expected) {
      state.done += 1
      return route.fulfill({ json: { outcome: 'missed', opponentReply: null, result: result(0, ['d2d8', 'a8d8', 'd1d8']) } })
    }
    state.played += 1
    if (state.played === 1) return route.fulfill({ json: { outcome: 'correct', opponentReply: 'a8d8', result: null } })
    state.done += 1
    state.solved += 1
    state.points += 2
    return route.fulfill({ json: { outcome: 'solved', opponentReply: null, result: result(2, []) } })
  })
}

async function play(page: Page, from: string, to: string) {
  await page.locator(`[data-square="${from}"]`).click()
  await page.locator(`[data-square="${to}"]`).click()
}

test('a Woodpecker set is made, solved, paused, missed and finished', async ({ page }) => {
  await stubApi(page, 'connected')
  await stubWoodpecker(page)
  await page.goto('/#/training/thinking')
  await page.getByRole('link', { name: 'Open Woodpecker' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Woodpecker' })).toBeVisible()

  await page.getByRole('button', { name: 'Start: Mixed' }).click()
  await expect(page.getByText('1 of 2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hint' })).toHaveCount(0)

  // Pausing takes the position away.
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText('The board is hidden while you pause.')).toBeVisible()
  await expect(page.locator('[data-square="d2"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Continue' }).click()

  await play(page, 'd2', 'd8')
  await expect(page.getByText('Your opponent replied')).toBeVisible()
  await play(page, 'd1', 'd8')
  await expect(page.getByText('2 of 2 points')).toBeVisible()

  await page.getByRole('button', { name: 'Next puzzle' }).click()
  await play(page, 'd2', 'd3')
  await expect(page.getByText('Missed', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'See your results' }).click()

  await expect(page.getByRole('button', { name: 'Start cycle 2' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Cycles: Mixed' }).getByRole('cell', { name: '50%' })).toBeVisible()
})
