import { expect, test, type Locator, type Page } from '@playwright/test'
import { stubApi } from './api'

const START = 'Go on with puzzle 7 of 20'
const FEN = '2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30'
const size = (tactic: string, first: string, second: string | null, puzzles: number, low = 1500) =>
  ({ tactic, first, second, band: `${low}-${low + 50}`, low, high: low + 50, puzzles })
const SIZES = [
  ...['queen', 'rook', 'bishop', 'knight', 'pawn', 'king'].map((piece) => size('fork', piece, null, 25_000)),
  size('fork', 'knight', null, 15_675, 1700),
  ...['pin', 'skewer', 'sacrifice', 'attraction', 'deflection', 'capturingDefender', 'interference', 'clearance', 'hangingPiece',
    'trappedPiece', 'intermezzo', 'quietMove', 'defensiveMove', 'xRayAttack', 'collinearMove', 'attackingF2F7']
    .map((tactic) => size(tactic, 'rook', 'takes', 9_000)),
]
const SET = { number: 2, puzzles: 20, started: 6, clean: 5 }

async function openTactics(page: Page) {
  await stubApi(page, 'connected')
  await page.route(/\/api\/training\/puzzles\/tactics/, (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/tactics')) return route.fulfill({ json: { sizes: SIZES } })
    if (!path.endsWith('/attempts')) return route.fulfill({ json: { set: SET } })
    return route.fulfill({ status: 201, json: {
      attempt: { attemptId: 7, puzzleId: 42, externalId: '4p7AO', positionFen: FEN, setupMove: 'b1f5', rating: 1650, ownerMoves: 2,
        fastSolveLimitMillis: 30_000, currentList: null },
      set: { ...SET, started: 7 },
    } })
  })
  await page.goto('/#/training/tactical-recognition')
  await expect(page.getByRole('button', { name: START })).toBeVisible()
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('Not on screen')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height }
}

for (const [width, height] of [[1280, 600], [1280, 720], [1440, 900], [1920, 1080]]) {
  test(`Tactical recognition fits on one screen with its board in place at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openTactics(page)
    const board = await boxOf(page.locator('[data-active-board]'))
    const start = await boxOf(page.getByRole('button', { name: START }))
    const tactic = page.getByRole('button', { name: /^Tactic / })
    expect((await boxOf(tactic)).right).toBeLessThan(board.x)
    // Start is at the foot of the choices, next to the board.
    expect(start.right).toBeLessThan(board.x)
    expect(board.x - start.right).toBeLessThan(30)
    expect(start.bottom).toBeLessThanOrEqual(height)
    expect(board.bottom - start.bottom).toBeLessThan(30)
    // The page itself has nothing to scroll to.
    const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
    expect(await overflow()).toBeLessThanOrEqual(1)

    // The open list and a tactic with two choices scroll inside the column.
    await tactic.click()
    expect(await overflow()).toBeLessThanOrEqual(1)
    expect(await boxOf(page.getByRole('button', { name: START }))).toEqual(start)
    await page.getByRole('button', { name: /^Pin/ }).click()
    await expect(page.getByRole('combobox', { name: 'What the pin does' })).toBeVisible()
    await expect(page.getByRole('button', { name: START })).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(1)
    expect(await boxOf(page.locator('[data-active-board]'))).toEqual(board)

    // A box takes half of the column, and its number stands beside it, next to the board.
    const pins = await boxOf(page.getByRole('combobox', { name: 'What the pin does' }))
    const amount = await boxOf(page.getByText('9,000 puzzles').first())
    expect(amount.x).toBeGreaterThan(pins.right)
    expect(pins.width).toBeLessThan((board.x - pins.x) / 2)
    expect(board.x - amount.right).toBeLessThan(30)

    // The row of buttons is in its place before the first puzzle, and the gear opens over it.
    const settings = page.getByRole('button', { name: 'Settings', exact: true })
    const before = await boxOf(settings)
    expect(before.bottom).toBeLessThanOrEqual(height)
    await settings.click()
    const box = await boxOf(page.getByRole('dialog', { name: 'Settings' }))
    expect(box.x).toBeGreaterThan(board.right)
    expect(box.bottom).toBeLessThanOrEqual(before.y + 1)
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: START }).click()
    await expect(page.getByRole('heading', { name: 'White to move' })).toBeInViewport()
    // The hint and the puzzle's place are side by side, close under the side to move.
    const title = await boxOf(page.getByRole('heading', { name: 'White to move' }))
    const hint = await boxOf(page.getByRole('button', { name: 'Hint' }))
    const place = await boxOf(page.getByText('7 of 20', { exact: true }))
    expect(hint.y - title.bottom).toBeLessThan(30)
    expect(place.x).toBeGreaterThan(hint.right)
    expect(Math.abs(place.y - hint.y)).toBeLessThan(10)
    const cancel = await boxOf(page.getByRole('button', { name: 'Cancel', exact: true }))
    expect(cancel.x).toBeGreaterThan(place.right)
    expect(Math.abs(cancel.y - hint.y)).toBeLessThan(2)
    for (const name of ['Hint', 'Questions before you move']) {
      const button = await boxOf(page.getByRole('button', { name, exact: true }))
      expect(button.x).toBeGreaterThan(board.right)
      expect(button.bottom).toBeLessThanOrEqual(height)
    }
    expect(await boxOf(settings)).toEqual(before)
    expect(await boxOf(page.locator('[data-active-board]'))).toEqual(board)
    expect(await overflow()).toBeLessThanOrEqual(1)
  })
}

test('in a narrow window the puzzle comes under the board, before the choices', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 })
  await openTactics(page)
  const board = await boxOf(page.locator('[data-active-board]'))
  const start = await boxOf(page.getByRole('button', { name: START }))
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
  await page.getByRole('button', { name: START }).click()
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
