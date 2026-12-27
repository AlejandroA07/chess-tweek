import { expect, test, type Locator, type Page } from '@playwright/test'
import { stubApi } from './api'

/** Practice positions with no saved games, ready for White's first move; the start request is recorded. */
async function openGuidedGame(page: Page) {
  await stubApi(page, 'connected')
  await page.route('**/api/training/guided-game/games', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { games: [], ratings: { lowest: 400, highest: 3200, standard: 1500 } } })
      return
    }
    // The start is answered with an error: the test only needs to see that a move asked for it.
    await route.fulfill({ status: 500, json: { error: 'internal' } })
  })
  await page.route('**/api/training/guided-game/start-games', (route) =>
    route.fulfill({ json: { recent: [], favorites: [] } }))
  await page.goto('/#/training/thinking/game')
  await expect(page.getByText('Play your first move on the board to start.').first()).toBeVisible()
}

/** The centre of a square on screen. */
async function centre(page: Page, square: string) {
  const box = await page.locator(`[data-square="${square}"]`).boundingBox()
  if (box === null) throw new Error(`Square ${square} is not on screen`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('a piece dragged with the mouse plays its move', async ({ page }) => {
  await openGuidedGame(page)
  const started = page.waitForRequest((request) =>
    request.url().endsWith('/api/training/guided-game/games') && request.method() === 'POST')

  const from = await centre(page, 'e2')
  const to = await centre(page, 'e4')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  // While held, the piece follows the pointer.
  const held = await page.getByTestId('dragged-piece').boundingBox()
  expect(held).not.toBeNull()
  expect(Math.abs(held!.x + held!.width / 2 - to.x)).toBeLessThan(4)
  expect(Math.abs(held!.y + held!.height / 2 - to.y)).toBeLessThan(4)
  await page.mouse.up()

  expect((await started).postDataJSON()).toMatchObject({ side: 'white', rating: 1500 })
  await expect(page.getByTestId('dragged-piece')).toHaveCount(0)
})

test('a piece let go off the board plays nothing', async ({ page }) => {
  await openGuidedGame(page)
  let starts = 0
  page.on('request', (request) => {
    if (request.url().endsWith('/api/training/guided-game/games') && request.method() === 'POST') starts += 1
  })

  const from = await centre(page, 'e2')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(5, 5, { steps: 8 })
  await page.mouse.up()

  await expect(page.getByTestId('dragged-piece')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'e2, white pawn' })).toBeVisible()
  expect(starts).toBe(0)
})

/** A saved game opened on the board: 1. e4 e5, then the knights go out and back until {@code count} moves. */
async function openSavedGame(page: Page, count: number) {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const pawns = 'pppp1ppp/8/4p3/4P3'
  const cycle = [
    { move: 'g1f3', san: 'Nf3', placement: `rnbqkbnr/${pawns}/5N2/PPPP1PPP/RNBQKB1R b` },
    { move: 'g8f6', san: 'Nf6', placement: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w' },
    { move: 'f3g1', san: 'Ng1', placement: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/8/PPPP1PPP/RNBQKBNR b' },
    { move: 'f6g8', san: 'Ng8', placement: `rnbqkbnr/${pawns}/8/PPPP1PPP/RNBQKBNR w` },
  ]
  const line = Array.from({ length: count }, (_, ply) => {
    const played = ply === 0 ? { move: 'e2e4', san: 'e4', placement: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b' }
      : ply === 1 ? { move: 'e7e5', san: 'e5', placement: `rnbqkbnr/${pawns}/8/PPPP1PPP/RNBQKBNR w` } : cycle[(ply - 2) % 4]
    return { ply, move: played.move, san: played.san, fen: `${played.placement} KQkq - 0 ${Math.floor((ply + 1) / 2) + 1}` }
  })
  const review = {
    label: 'inaccuracy', mateEvent: 'none', lossPercentagePoints: 8, whiteExpectedAfter: 840, whiteCpAfter: -40,
    whiteMateAfter: null, bestLine: ['d2d4', 'd7d5'], bestLineSan: ['d4', 'd5'], answerLine: ['e7e5', 'g1f3'],
    answerLineSan: ['e5', 'Nf3'], secondLine: ['c2c4'], secondLineSan: ['c4'],
  }
  const last = line[count - 1]
  await stubApi(page, 'connected')
  await page.route('**/api/training/guided-game/games', (route) =>
    route.fulfill({ json: { games: [], ratings: { lowest: 400, highest: 3200, standard: 1500 } } }))
  await page.route('**/api/training/guided-game/start-games', (route) =>
    route.fulfill({ json: { recent: [], favorites: [] } }))
  await page.route('**/api/training/guided-game/games/4', (route) => route.fulfill({ json: {
    id: 4, ownerSide: 'white', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, saved: true,
    title: 'Morning game', phase: 'owner_to_move', result: null, ending: null, startFen: start, openingPlies: 0,
    fen: last.fen, previousFen: line[count - 2].fen, lastMove: last.move, lastMoveSan: last.san, ply: count, retriedHere: [],
    moves: line.map((played) => played.ply % 2 === 0
      ? { ...played, byOwner: true, manual: false, reply: null, attempts: [
        { attemptNumber: 0, move: played.move, moveSan: played.san, helpLevel: 'full', state: 'kept', answers: {}, review },
      ] }
      : { ...played, byOwner: false, manual: false, reply: { rank: 1, listed: 3, games: 2000 }, attempts: [] }),
  } }))
  await page.goto('/#/training/thinking/game/4')
  await expect(page.getByRole('heading', { name: 'Saved game', exact: true })).toBeVisible()
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('Not on screen')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height }
}

for (const [width, height] of [[1280, 720], [1512, 830], [1920, 1080]]) {
  test(`the board fills the window between its two sides at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openSavedGame(page, 2)
    const header = await boxOf(page.getByRole('banner'))
    const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Practice positions' }))
    const back = await boxOf(page.getByRole('link', { name: 'Back to Training dashboard' }))
    const board = await boxOf(page.getByRole('group', { name: /^Practice positions: you play white/ }))
    const bar = await boxOf(page.getByTestId('evaluation-bar'))
    const moves = await boxOf(page.getByRole('region', { name: 'Moves' }))
    const white = await boxOf(page.getByRole('button', { name: 'Show 1. e4' }))
    const black = await boxOf(page.getByRole('button', { name: 'Show 1… e5' }))
    const verdict = await boxOf(page.getByRole('heading', { name: /^1\. e4 is/ }))
    const steps = await boxOf(page.getByRole('group', { name: 'Move navigation' }))
    const flip = await boxOf(page.getByRole('button', { name: 'Flip board' }))
    const replies = await boxOf(page.getByRole('region', { name: 'Your opponent’s replies' }))
    const record = await boxOf(page.getByRole('region', { name: 'Saved game', exact: true }))

    // One top line, close under the header: the title, the board, the way back.
    expect(title.y - header.bottom).toBeLessThan(12)
    expect(Math.abs(board.y - title.y)).toBeLessThan(2)
    expect(Math.abs(back.y - title.y)).toBeLessThan(2)
    // The board is square and reaches the bottom of the window without a scroll.
    expect(Math.abs(board.width - board.height)).toBeLessThan(2)
    expect(board.bottom).toBeLessThanOrEqual(height)
    expect(height - board.bottom).toBeLessThan(12)
    // Left: the replies, then the record, under the title.
    expect(replies.y).toBeGreaterThan(title.bottom)
    expect(replies.right).toBeLessThan(board.x)
    expect(record.y).toBeGreaterThanOrEqual(replies.bottom)
    // Right: the bar, then the moves in two columns with the comment under them.
    expect(bar.x).toBeGreaterThan(board.right)
    expect(moves.x).toBeGreaterThan(bar.right)
    expect(moves.y).toBeGreaterThan(back.bottom)
    expect(Math.abs(black.y - white.y)).toBeLessThan(1)
    expect(black.x).toBeGreaterThanOrEqual(white.right)
    expect(verdict.y).toBeGreaterThan(white.bottom)
    // The board's buttons, on one line level with the board's bottom edge.
    expect(steps.y).toBeGreaterThanOrEqual(moves.bottom)
    expect(Math.abs(flip.y - steps.y)).toBeLessThan(2)
    expect(Math.abs(flip.bottom - board.bottom)).toBeLessThan(2)
    expect(flip.right).toBeLessThanOrEqual(width)
  })
}

test('a long game scrolls inside its box, and the arrows look back through it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openSavedGame(page, 2)
  const short = await boxOf(page.getByRole('region', { name: 'Moves' }))
  await openSavedGame(page, 80)
  await page.reload()
  const moves = page.getByRole('region', { name: 'Moves' })
  const last = page.getByRole('button', { name: 'Show 40… Nf6' })
  await expect(last).toBeInViewport()
  const long = await boxOf(moves)
  expect(long.height).toBe(short.height)
  await expect(page.getByRole('heading', { name: /^40\. Nf3 is/ })).toBeInViewport()

  // A click on the board, then the keys: the board, the marked move and the comment go back together.
  await page.getByRole('button', { name: 'a2, white pawn' }).click()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: 'Show 40. Nf3' })).toHaveAttribute('aria-current', 'step')
  await expect(page.getByRole('button', { name: 'g8, black knight' })).toBeVisible()
  await page.getByRole('button', { name: 'First position' }).click()
  await expect(page.getByRole('button', { name: 'Show 1. e4' })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'e2, white pawn' })).toBeVisible()
  await page.getByRole('button', { name: 'Last position' }).click()
  await expect(last).toBeInViewport()
})

test('the board shows no line around it after a click and the keys, only when Tab reaches it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openSavedGame(page, 4)
  const board = page.getByRole('group', { name: /^Practice positions: you play white/ })
  await page.getByRole('button', { name: 'a2, white pawn' }).click()
  // Looking back in a saved game disables the squares, and the board keeps the focus.
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: 'a2, white pawn' })).toBeDisabled()
  await expect(board).toBeFocused()
  await expect(board).toHaveCSS('outline-style', 'none')
  await expect(board).toHaveCSS('border-top-width', '0px')

  await page.keyboard.press('Shift+Tab')
  await expect(board).not.toBeFocused()
  await page.keyboard.press('Tab')
  await expect(board).toBeFocused()
  await expect(board).toHaveCSS('outline-style', 'solid')
})

test('Play a game fits the window and plays a move, the reply, and a resignation', async ({ page }) => {
  await stubApi(page, 'connected')
  const start = {
    id: 7, ownerSide: 'white', rating: 1500, minutes: 10, openings: [], phase: 'owner_to_move', ply: 0,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', lastMove: null, ownerMs: 600_000,
    botMs: 600_000, clockRunning: false, ending: null, result: null, storedGameId: null,
  }
  const afterMove = {
    ...start, phase: 'bot_to_move', ply: 1, lastMove: 'e2e4',
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  }
  const afterReply = {
    ...start, ply: 2, lastMove: 'e7e5', clockRunning: true,
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  }
  const over = {
    ...afterReply, phase: 'finished', clockRunning: false, ending: 'resignation', result: 'loss',
    storedGameId: 'abcdefgh01234567',
  }
  let current: object | null = null
  await page.route('**/api/training/bot-games**', async (route) => {
    if (route.request().method() === 'POST') {
      current = start
      await route.fulfill({ status: 201, json: start })
      return
    }
    await route.fulfill({ json: {
      game: current, ratings: [], repertoires: [],
      choices: {
        lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
        minutes: [3, 5, 10, 15, 30, 60], standardMinutes: 10, winsToBeat: 5, maxOpenings: 50,
      },
    } })
  })
  for (const [path, answer] of [['7/moves/0', afterMove], ['7/replies/1', afterReply], ['7/resign', over]] as const) {
    await page.route(`**/api/training/bot-games/${path}`, async (route) => {
      current = answer
      await route.fulfill({ json: answer })
    })
  }

  await page.goto('/#/training/thinking/play')
  await page.getByRole('button', { name: 'Start the game' }).click()
  const game = page.getByRole('region', { name: 'The game' })
  await game.scrollIntoViewIfNeeded()
  const box = await game.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.height).toBeLessThanOrEqual(page.viewportSize()!.height)

  const from = await centre(page, 'e2')
  const to = await centre(page, 'e4')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: /^e5, black pawn/ })).toBeVisible()
  await expect(page.getByRole('timer', { name: 'Your clock' })).toHaveText(/^9:5\d$/)

  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: 'Resign the game' }).click()
  await expect(page.getByText('You resigned.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open the game' })).toHaveAttribute('href', '#/games/bot/abcdefgh01234567')
})
