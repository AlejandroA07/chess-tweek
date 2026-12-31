import { expect, test, type Locator, type Page } from '@playwright/test'
import { stubApi } from './api'

const FEN = '2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30'
const pack = (low: number, puzzles: number, progress: { presented: number; lastRating: number } | null = null) =>
  ({ key: `${low}-${low + 200}`, low, high: low + 200, puzzles, progress })
const family = (key: string, puzzles: number) => ({ key, puzzles, packages: [pack(1500, puzzles)] })
const MOTIFS = [
  { motif: 'fork', families: ['knight', 'queen', 'rook', 'bishop', 'pawn', 'king'].map((key) => family(key, 25_000)) },
  { motif: 'pin', families: ['rook-wins', 'rook-holds', 'queen-wins', 'queen-holds'].map((key) => family(key, 9_000)) },
  { motif: 'smotheredMate', families: [family('smothered-mate', 640)] },
]
const TARGETS = ['n-kq', 'n-kr', 'n-qr', 'n-kb', 'n-kn', 'n-rr'].map((key) => family(key, 900))

async function openTactics(page: Page) {
  await stubApi(page, 'connected')
  await page.route('**/api/training/puzzles/families**', (route) => route.fulfill({ json: { motifs: MOTIFS } }))
  await page.route('**/api/training/puzzles/families/fork/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/attempts')) {
      return route.fulfill({ status: 201, json: {
        attempt: { attemptId: 7, puzzleId: 42, externalId: '4p7AO', positionFen: FEN, setupMove: 'b1f5', rating: 1650, ownerMoves: 2,
          fastSolveLimitMillis: 30_000, currentList: null },
        progress: { presented: 35, lastRating: 1650 },
      } })
    }
    if (path.endsWith('/groups')) return route.fulfill({ json: { motif: 'fork', key: 'knight', targets: TARGETS, exact: [] } })
    const packages = [pack(1500, 25_659, { presented: 34, lastRating: 1612 }), pack(1700, 15_675)]
    return route.fulfill({ json: { motif: 'fork', key: 'knight', packages, targetGroups: 6, exactGroups: 0 } })
  })
  await page.goto('/#/training/tactic-patterns')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('Not on screen')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height }
}

for (const [width, height] of [[1280, 600], [1280, 720], [1440, 900], [1920, 1080]]) {
  test(`Tactic patterns fits on one screen with its board in place at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openTactics(page)
    const board = await boxOf(page.locator('[data-active-board]'))
    const start = await boxOf(page.getByRole('button', { name: 'Start', exact: true }))
    const tactic = page.getByRole('button', { name: /^Tactic / })
    expect((await boxOf(tactic)).right).toBeLessThan(board.x)
    expect(start.x).toBeGreaterThan(board.right)
    expect(start.bottom).toBeLessThanOrEqual(height)
    // The page itself has nothing to scroll to.
    const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
    expect(await overflow()).toBeLessThanOrEqual(1)

    // The open list and the longest set of choices scroll inside the column.
    await tactic.click()
    await page.getByRole('button', { name: 'Pins', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('combobox', { name: 'How alike' }).selectOption('target')
    await expect(page.getByRole('button', { name: /^Group / })).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(1)
    expect(await boxOf(page.locator('[data-active-board]'))).toEqual(board)

    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'White to move' })).toBeInViewport()
    for (const name of ['Hint', 'Show solution', 'Questions before you move']) {
      const button = await boxOf(page.getByRole('button', { name, exact: true }))
      expect(button.x).toBeGreaterThan(board.right)
      expect(button.bottom).toBeLessThanOrEqual(height)
    }
    expect(await boxOf(page.locator('[data-active-board]'))).toEqual(board)
    expect(await overflow()).toBeLessThanOrEqual(1)
  })
}

test('in a narrow window the puzzle comes under the board, before the choices', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 })
  await openTactics(page)
  const board = await boxOf(page.locator('[data-active-board]'))
  const start = await boxOf(page.getByRole('button', { name: 'Start', exact: true }))
  const tactic = await boxOf(page.getByRole('button', { name: /^Tactic / }))
  expect(start.y).toBeGreaterThanOrEqual(board.bottom)
  expect(tactic.y).toBeGreaterThan(start.bottom)
  expect(tactic.right).toBeLessThanOrEqual(820)
})

test('takes no puzzle move from an earlier position, and says so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTactics(page)
  const sent: string[] = []
  await page.route('**/api/training/puzzles/attempts/7/moves', (route) => {
    sent.push((route.request().postDataJSON() as { move: string }).move)
    return route.fulfill({ json: { outcome: 'correct', opponentReply: 'g8f7', wrongMoves: 0, completion: null } })
  })
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('heading', { name: 'White to move' }).waitFor()
  await page.getByRole('button', { name: 'c8, white knight' }).click()
  await page.getByRole('button', { name: 'e7, empty' }).click()
  await expect(page.getByRole('button', { name: 'f7, black king' })).toBeVisible()

  // A small scroll over the board is enough to step back.
  await page.getByRole('button', { name: 'e7, white knight' }).hover()
  await page.mouse.wheel(0, -3)
  await page.getByRole('button', { name: 'g8, black king' }).waitFor()
  await page.mouse.wheel(0, -3)
  await page.getByRole('button', { name: 'c8, white knight' }).click()
  await page.getByRole('button', { name: 'e7, empty' }).click()

  await expect(page.getByRole('button', { name: 'e7, white knight' })).toHaveAttribute('aria-pressed', 'false')
  const message = page.getByText(/That was an earlier position/)
  await expect(message).toBeInViewport({ ratio: 1 })
  expect((await boxOf(message)).height).toBeGreaterThan(10)
  expect(sent).toEqual(['c8e7'])
})
