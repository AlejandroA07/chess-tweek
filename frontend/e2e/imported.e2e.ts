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

test('a chosen file fills the box and is imported as its text', async ({ page }) => {
  let sent: unknown = null
  await stubApi(page, 'disconnected')
  await page.route('**/api/imports', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { imports: [] } })
    sent = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { id: 7 } })
  })
  await page.route('**/api/imports/preview', (route) =>
    route.fulfill({ json: { games: 0, positions: 1, withSolution: 0, skippedCount: 0, skipped: [] } }))
  await page.route('**/api/imports/7', (route) => route.fulfill({
    json: { id: 7, title: 'Mates', createdAt: '2026-12-26T10:00:00Z', games: [], positions: [] },
  }))
  await page.goto('/#/imported')
  await page.getByLabel('Title').fill('Mates')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose file' }).press('Enter')
  await (await chooser).setFiles('e2e/fixtures/mates.txt')
  await expect(page.getByText('The text of mates.txt is in the box below.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeFocused()
  await expect(page.getByLabel('PGN or FEN')).toHaveValue(`${BACK_RANK}\n`)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Mates' })).toBeVisible()
  expect(sent).toEqual({ title: 'Mates', text: `${BACK_RANK}\n` })
})

test('a long file name does not widen a narrow page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await stubApi(page, 'disconnected')
  await page.route('**/api/imports', (route) => route.fulfill({ json: { imports: [] } }))
  await page.goto('/#/imported')
  await page.getByLabel('File to import').evaluate((input: HTMLInputElement, text) => {
    const files = new DataTransfer()
    files.items.add(new File([text], `${'long'.repeat(50)}.txt`))
    input.files = files.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, BACK_RANK)
  await expect(page.getByText(/^The text of long/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('moves on a position without a solution are free, and are checked when asked', async ({ page }) => {
  await stubApi(page, 'disconnected')
  await page.route('**/api/imports/7', (route) => route.fulfill({
    json: {
      id: 7, title: 'Mates', createdAt: '2026-12-26T10:00:00Z', games: [],
      positions: [{ number: 1, fen: BACK_RANK, name: null, comment: null, solverMoves: 0, progress: null }],
    },
  }))
  const asked: unknown[] = []
  await page.route('**/api/study/playthrough/move', (route) => {
    asked.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        move: { uci: 'd1d2', san: 'Rd2', fen: BACK_RANK }, reply: null, theory: false, lichessFailed: false,
        judgement: {
          playedBest: false, label: 'blunder', mateEvent: 'missed_mate', bestLine: [{ uci: 'd1d8', san: 'Rd8#', fen: BACK_RANK }],
        },
      },
    })
  })
  await page.goto('/#/imported/7/positions/1')
  await page.getByRole('button', { name: 'd1, white rook' }).click()
  await page.getByRole('button', { name: /^d2, / }).click()
  await expect(page.getByRole('button', { name: 'd2, white rook' })).toBeVisible()
  expect(asked).toEqual([])
  await page.getByRole('checkbox', { name: 'Check my moves' }).check()
  await expect(page.getByRole('listitem').filter({ hasText: 'Rd2' })).toHaveText('Rd2 Blunder. It missed a forced mate. Better: Rd8#')
  await expect(page.getByTestId('best-move-arrow')).toHaveCount(0)
  await page.getByRole('button', { name: 'Reset position' }).click()
  await expect(page.getByRole('button', { name: 'd1, white rook' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset position' })).toBeFocused()
  expect(asked).toHaveLength(1)
})
