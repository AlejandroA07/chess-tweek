import { expect, test, type Locator, type Page } from '@playwright/test'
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
    remainingMoves, points, maxPoints: 2, elapsedMillis: 4_000,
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

  await page.getByRole('button', { name: 'Start', exact: true }).click()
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
  await page.getByRole('button', { name: 'See your results' }).click()

  await expect(page.getByRole('button', { name: 'Start cycle 2' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Cycles: Mixed' }).getByRole('cell', { name: '50%' })).toBeVisible()
})

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('Not on screen')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height }
}

for (const [width, height] of [[1280, 600], [1280, 720], [1440, 900], [1920, 1080]]) {
  test(`Woodpecker fits on one screen with its board in place at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await stubApi(page, 'connected')
    await stubWoodpecker(page)
    await page.goto('/#/training/woodpecker')
    const start = page.getByRole('button', { name: 'Start', exact: true })
    await expect(start).toBeVisible()
    const place = page.locator('[data-active-board]')
    const board = await boxOf(place)
    const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
    expect((await boxOf(page.getByRole('radio', { name: 'Opening' }))).right).toBeLessThan(board.x)
    expect((await boxOf(start)).right).toBeLessThan(board.x)
    expect((await boxOf(start)).bottom).toBeLessThanOrEqual(height)
    expect((await boxOf(start)).y).toBeGreaterThan((await boxOf(page.getByRole('radio', { name: 'Opening' }))).bottom)
    // The board's buttons keep their place, before a puzzle and during one, and their box fits.
    const gear = page.getByRole('button', { name: 'Settings', exact: true })
    const gearPlace = await boxOf(gear)
    expect(gearPlace.x).toBeGreaterThan(board.right)
    expect(gearPlace.bottom).toBeLessThanOrEqual(height)
    await gear.click()
    expect((await boxOf(page.getByRole('dialog', { name: 'Settings' }))).y).toBeGreaterThanOrEqual(0)
    await page.keyboard.press('Escape')
    expect(await overflow()).toBeLessThanOrEqual(1)

    await start.click()
    await expect(page.getByRole('heading', { name: 'White to move' })).toBeInViewport()
    expect(await boxOf(gear)).toEqual(gearPlace)
    for (const name of ['Pause', 'Show solution', 'Questions before you move']) {
      const button = await boxOf(page.getByRole('button', { name, exact: true }))
      expect(button.x).toBeGreaterThan(board.right)
      expect(button.bottom).toBeLessThanOrEqual(height)
    }
    expect(await boxOf(place)).toEqual(board)

    await page.getByRole('button', { name: 'Pause' }).click()
    await expect(page.getByText('The board is hidden while you pause.')).toBeVisible()
    expect(await boxOf(place)).toEqual(board)
    await page.getByRole('button', { name: 'Continue' }).click()

    // The results take the board's place and nothing more.
    await page.getByRole('button', { name: 'Show solution' }).waitFor()
    await play(page, 'd2', 'd3')
    await page.getByRole('button', { name: 'Results', exact: true }).click()
    const results = await boxOf(page.getByRole('region', { name: 'Results: Mixed' }))
    expect(results.right).toBeLessThanOrEqual(board.right + 1)
    expect(results.bottom).toBeLessThanOrEqual(height)
    expect(await boxOf(place)).toEqual(board)
    expect(await overflow()).toBeLessThanOrEqual(1)
  })
}

test('in a narrow window the Woodpecker puzzle comes under the board, before the choices', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 })
  await stubApi(page, 'connected')
  await stubWoodpecker(page)
  await page.goto('/#/training/woodpecker')
  const start = await boxOf(page.getByRole('button', { name: 'Start', exact: true }))
  const board = await boxOf(page.locator('[data-active-board]'))
  const choice = await boxOf(page.getByRole('radio', { name: 'Opening' }))
  const gear = await boxOf(page.getByRole('button', { name: 'Settings', exact: true }))
  expect(gear.y).toBeGreaterThanOrEqual(board.bottom)
  // Start stands over the choices here, nearer the board, as on Tactical recognition.
  expect(start.y).toBeGreaterThan(gear.bottom)
  expect(choice.y).toBeGreaterThan(start.bottom)
  expect(choice.right).toBeLessThanOrEqual(820)
})
