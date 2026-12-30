import { expect, test, type Locator, type Page } from '@playwright/test'
import { stubApi } from './api'

/** The Explorer as left with Autoreplay and the verdicts on; the first visit has both off. */
async function switchOn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('chess-tweek.explorer.autoreplay', 'on')
    localStorage.setItem('chess-tweek.explorer.stockfish-verdicts', 'on')
  })
}

/** The Explorer with no saved games, ready for White's first move; the start request is recorded. */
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
  await page.goto('/#/training/explorer')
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
  await switchOn(page)
  await page.route('**/api/training/guided-game/games', (route) =>
    route.fulfill({ json: { games: [], ratings: { lowest: 400, highest: 3200, standard: 1500 } } }))
  await page.route('**/api/training/guided-game/start-games', (route) =>
    route.fulfill({ json: { recent: [], favorites: [] } }))
  await page.route('**/api/training/guided-game/games/4', (route) => route.fulfill({ json: {
    id: 4, ownerSide: 'white', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, saved: true,
    title: 'Morning game', phase: 'owner_to_move', result: null, ending: null, startFen: start, openingPlies: 0,
    fen: last.fen, previousFen: line[count - 2].fen, lastMove: last.move, lastMoveSan: last.san, ply: count, retriedHere: [],
    openings: [{ ply: 1, eco: 'B00', name: 'King\'s Pawn Game' }, { ply: 2, eco: 'C20', name: 'King\'s Pawn Game: a name long enough for two lines beside the board' }],
    moves: line.map((played) => played.ply % 2 === 0
      ? { ...played, byOwner: true, manual: false, reply: null, attempts: [
        { attemptNumber: 0, move: played.move, moveSan: played.san, helpLevel: 'full', state: 'kept', answers: {}, review },
      ] }
      : { ...played, byOwner: false, manual: false, reply: { rank: 1, listed: 3, games: 2000 }, attempts: [] }),
  } }))
  const played = [['e2e4', 'e4', 90_000_000], ['d2d4', 'd4', 41_000_000], ['g1f3', 'Nf3', 6_000_000], ['c2c4', 'c4', 5_000_000],
    ['e2e3', 'e3', 4_000_000], ['b2b3', 'b3', 2_000_000], ['g2g3', 'g3', 1_500_000], ['f2f4', 'f4', 1_200_000],
    ['b1c3', 'Nc3', 900_000], ['d2d3', 'd3', 800_000], ['c2c3', 'c3', 500_000], ['b2b4', 'b4', 400_000]] as const
  await page.route('**/api/explorer/lichess?**', (route) => route.fulfill({ json: {
    opening: null, results: { white: 80_000_000, draws: 3_300_000, black: 70_000_000 }, topGames: [], fetchedAt: '2026-12-27T10:00:00Z', stale: false,
    moves: played.map(([uci, san, white]) => ({ uci, san, averageRating: 1700, results: { white, draws: 0, black: 0 } })),
  } }))
  await page.route('**/api/explorer/notes?**', (route) => route.fulfill({ json: { note: { text: 'My plan here.', updatedAt: '2026-12-28T10:00:00Z' } } }))
  await page.route('**/api/explorer/notes/list', (route) => route.fulfill({ json: { notes: [] } }))
  const study = { id: 'AbCd1234', name: 'Open games', author: 'Teacher', chapters: 1, sideLines: 0, sideLinesLeftOut: 0,
    fetchedAt: '2026-12-26T10:00:00Z', url: 'https://lichess.org/study/AbCd1234' }
  await page.route('**/api/study/sources/at?**', (route) => route.fulfill({ json: { chapterCount: 8, matches: Array.from({ length: 8 }, (_, chapterIndex) => ({
    study, chapterIndex, chapterName: `Chapter ${chapterIndex + 1}`, chapterUrl: `${study.url}/AbCdEfGh`, start,
    main: { ply: 2, comment: 'A comment by the author, long enough to take more than one line beside the board.', next: ['Nf3', 'Nc6'] },
    sideLines: [], sideLineCount: 0,
  })) } }))
  await page.goto('/#/training/explorer/game/4')
  await expect(page.getByRole('region', { name: 'Moves' }).getByRole('button', { name: 'Show 1. e4' })).toBeAttached()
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
    const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Explorer' }))
    const back = await boxOf(page.getByRole('link', { name: 'Back to Practice dashboard' }))
    const board = await boxOf(page.getByRole('group', { name: /^Explorer: you play white/ }))
    const bar = await boxOf(page.getByTestId('evaluation-bar'))
    const moves = await boxOf(page.getByRole('region', { name: 'Moves' }))
    const white = await boxOf(page.getByRole('button', { name: 'Show 1. e4' }))
    const black = await boxOf(page.getByRole('button', { name: 'Show 1… e5' }))
    const verdict = await boxOf(page.getByRole('heading', { name: /^1\. e4 is/ }))
    const steps = await boxOf(page.getByRole('group', { name: 'Move navigation' }))
    const flip = await boxOf(page.getByRole('button', { name: 'Flip board' }))
    await expect(page.getByRole('button', { name: 'Play e4' })).toBeVisible()
    const replies = await boxOf(page.getByRole('region', { name: 'Your opponent’s replies' }))

    // One top line, close under the header: the title, the board, the way back.
    expect(title.y - header.bottom).toBeLessThan(12)
    expect(Math.abs(board.y - title.y)).toBeLessThan(2)
    expect(Math.abs(back.y - board.y)).toBeLessThan(2)
    expect(back.right).toBeLessThanOrEqual(width)
    // The board is square and reaches the bottom of the window without a scroll.
    expect(Math.abs(board.width - board.height)).toBeLessThan(2)
    expect(board.bottom).toBeLessThanOrEqual(height)
    expect(height - board.bottom).toBeLessThan(12)
    // Left: the most played moves, down to the board's bottom edge.
    expect(replies.y).toBeGreaterThan(title.bottom)
    expect(replies.right).toBeLessThan(board.x)
    expect(Math.abs(replies.bottom - board.bottom)).toBeLessThan(2)
    // The least played move is reached by scrolling the list, not the page.
    await page.getByRole('button', { name: 'Play b4' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Play b4' })).toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect((await boxOf(page.getByRole('table', { name: /^Most played in Lichess/ }))).right).toBeLessThanOrEqual(replies.right + 1)
    // Right: the bar, then the moves in two columns with the comment under them.
    expect(bar.x).toBeGreaterThan(board.right)
    expect(moves.x).toBeGreaterThan(bar.right)
    expect(Math.abs(moves.y - board.y)).toBeLessThan(2)
    expect(back.x).toBeGreaterThanOrEqual(moves.right)
    expect(Math.abs(black.y - white.y)).toBeLessThan(1)
    expect(black.x).toBeGreaterThanOrEqual(white.right)
    // The box takes the top half of the board's height, with the comment in it, right under its move.
    expect(Math.abs(moves.bottom - (board.y + board.height / 2))).toBeLessThan(2)
    expect(verdict.y - white.bottom).toBeLessThan(20)
    expect(verdict.bottom).toBeLessThan(moves.bottom)
    await page.mouse.move(board.x + 50, board.y + 50)
    await page.mouse.wheel(0, -100)
    await expect(page.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
    await page.mouse.wheel(0, 100)
    await expect(page.getByRole('button', { name: 'Show 1… e5' })).toHaveAttribute('aria-current', 'step')
    // The studies and notes, between the moves and the board's buttons.
    const read = await boxOf(page.getByRole('region', { name: 'Studies and notes' }))
    expect(read.x).toBeGreaterThan(bar.right)
    expect(read.y).toBeGreaterThanOrEqual(moves.bottom)
    expect(read.bottom).toBeLessThanOrEqual(steps.y)
    // The board's buttons, on one line level with the board's bottom edge.
    expect(steps.y).toBeGreaterThanOrEqual(moves.bottom)
    expect(Math.abs(flip.y - steps.y)).toBeLessThan(2)
    expect(Math.abs(flip.bottom - board.bottom)).toBeLessThan(2)
    expect(flip.right).toBeLessThanOrEqual(width)
    // The opening's name, above the moves.
    const opening = await boxOf(page.getByText('King\'s Pawn Game: a name long enough'))
    expect(opening.y).toBeGreaterThanOrEqual(moves.y)
    expect(opening.bottom).toBeLessThanOrEqual(white.y)
    // Saving opens in the same place and fits too.
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    const save = page.getByRole('dialog', { name: 'Save' })
    expect((await boxOf(save)).y).toBeGreaterThan(header.bottom)
    expect(await save.evaluate((box) => [box.scrollHeight - box.clientHeight, box.scrollWidth - box.clientWidth])).toEqual([0, 0])
    // The settings open upwards from their button and fit in the window without a scroll.
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Settings' })
    const settings = await boxOf(dialog)
    expect(settings.y).toBeGreaterThan(header.bottom)
    expect(settings.bottom).toBeLessThanOrEqual(flip.y + 1)
    expect(settings.right).toBeLessThanOrEqual(width)
    const overflow = () => dialog.evaluate((box) => [box.scrollHeight - box.clientHeight, box.scrollWidth - box.clientWidth])
    expect(await overflow()).toEqual([0, 0])
    // Also where the system draws wider letters and arrows, as Linux does.
    await page.evaluate(() => {
      const wider = new CSSStyleSheet()
      wider.replaceSync('* { font-family: Verdana, sans-serif !important } select { padding-right: 34px !important }')
      document.adoptedStyleSheets = [wider]
    })
    expect(await overflow()).toEqual([0, 0])
  })
}

test('the studies and notes open and scroll inside the right column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openSavedGame(page, 2)
  const reading = page.getByRole('region', { name: 'Studies and notes' })
  const folded = await boxOf(reading)
  const board = await boxOf(page.getByRole('group', { name: /^Explorer: you play white/ }))
  const flip = await boxOf(page.getByRole('button', { name: 'Flip board' }))
  expect(folded.x).toBeGreaterThan(board.right)
  expect(folded.y).toBeGreaterThanOrEqual((await boxOf(page.getByRole('region', { name: 'Moves' }))).bottom)
  expect(folded.bottom).toBeLessThanOrEqual(flip.y)
  // The most played moves then have the whole left column, and all show without a scroll.
  await expect(page.getByRole('button', { name: 'Play b4' })).toBeInViewport()
  // Folded, all three lines show.
  await expect(reading.getByRole('button', { name: 'You have a note here' })).toBeInViewport()
  await reading.getByRole('button', { name: '1 study covers this position' }).click()
  await expect(reading.getByRole('link', { name: 'Chapter 1' })).toBeInViewport()
  const opened = await boxOf(reading)
  expect([opened.y, opened.height]).toEqual([folded.y, folded.height])
  expect(await reading.evaluate((box) => [box.scrollHeight > box.clientHeight, box.scrollWidth - box.clientWidth])).toEqual([true, 0])
  await reading.getByRole('button', { name: 'You have a note here' }).click()
  await reading.getByRole('button', { name: 'Edit note' }).click()
  await expect(reading.getByLabel('Your note')).toHaveValue('My plan here.')
  expect(await reading.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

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
  // In the middle of the game the comment comes along, under its own move and above the next one.
  await page.getByRole('button', { name: 'First position' }).click()
  for (let step = 0; step < 21; step += 1) await page.getByRole('button', { name: 'Next move' }).click()
  const comment = page.getByRole('heading', { name: /^11\. Ng1 is|^11\. Nf3 is/ })
  await expect(comment).toBeInViewport()
  expect((await boxOf(comment)).y).toBeLessThan((await boxOf(page.getByRole('button', { name: /^Show 12\. / }))).y)
  await page.getByRole('button', { name: 'First position' }).click()
  await expect(page.getByRole('button', { name: 'Show 1. e4' })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'e2, white pawn' })).toBeVisible()
  await page.getByRole('button', { name: 'Last position' }).click()
  await expect(last).toBeInViewport()
})

test('the board shows no line around it after a click and the keys, only when Tab reaches it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openSavedGame(page, 4)
  const board = page.getByRole('group', { name: /^Explorer: you play white/ })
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

for (const [width, height] of [[1280, 600], [1280, 720], [1440, 900], [1920, 1080]]) {
  test(`Play against Stockfish keeps its board in place from the choices to the result at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await stubApi(page, 'connected')
    const start = {
      id: 7, ownerSide: 'white', rating: 1500, minutes: 10, timed: true, openings: [], phase: 'owner_to_move', ply: 0,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [], sans: [], namedOpenings: [], ownerMs: 600_000,
      clockRunning: false, casual: false, ending: null, result: null, storedGameId: null,
    }
    const afterMove = {
      ...start, phase: 'bot_to_move', ply: 1, moves: ['e2e4'], sans: ['e4'],
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    }
    const afterReply = {
      ...start, ply: 2, moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'], clockRunning: true,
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
        game: current,
        ratings: [
          { rating: 1200, wins: 6, draws: 0, losses: 1, streak: 0, bestStreak: 5, beaten: true },
          { rating: 1500, wins: 2, draws: 1, losses: 3, streak: 2, bestStreak: 2, beaten: false },
        ],
        repertoires: [
          { id: 3, name: 'London System', opening: 'London System', subname: '', botSide: 'white' },
          { id: 4, name: 'London System (for blitz)', opening: 'London System', subname: 'for blitz', botSide: 'white' },
          { id: 5, name: 'Caro-Kann Defense', opening: 'Caro-Kann Defense', subname: '', botSide: 'black' },
        ],
        choices: {
          lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
          standardMinutes: 10, maxMinutes: 180, winsToBeat: 5, maxOpenings: 50,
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
    const group = page.getByRole('group', { name: /^(The starting position, seen as White|Play against Stockfish: you play white)/ })
    await expect(group).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
    // On one line with the title: the board as tall as the window, with a column on each side.
    const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Play against Stockfish' }))
    const board = await boxOf(group)
    const search = await boxOf(page.getByRole('searchbox', { name: 'Search openings' }))
    const steps = await boxOf(page.getByRole('group', { name: 'Move navigation' }))
    const flip = await boxOf(page.getByRole('button', { name: 'Flip board' }))
    const rating = await boxOf(page.getByRole('combobox', { name: 'Stockfish' }))
    const clock = await boxOf(page.getByRole('group', { name: 'Your clock' }))
    const play = await boxOf(page.getByRole('button', { name: 'Play', exact: true }))
    expect(Math.abs(board.y - title.y)).toBeLessThan(2)
    expect(Math.abs(board.width - board.height)).toBeLessThan(2)
    expect(height - board.bottom).toBeGreaterThanOrEqual(0)
    expect(height - board.bottom).toBeLessThan(12)
    // Left: the openings under the title.
    expect(await page.getByRole('heading', { level: 1 }).evaluate((heading) => {
      const text = document.createRange()
      text.selectNodeContents(heading)
      return text.getBoundingClientRect().right
    })).toBeLessThan(board.x)
    expect(search.y).toBeGreaterThan(title.bottom)
    expect(search.right).toBeLessThan(board.x)
    expect(Math.abs(steps.bottom - board.bottom)).toBeLessThan(8)
    expect(flip.x).toBeGreaterThanOrEqual(steps.right)
    const side = await boxOf(page.getByRole('radiogroup', { name: 'Your side' }))
    const ends = await boxOf(page.getByRole('group', { name: 'End the game' }))
    expect(ends.y).toBeGreaterThan(side.bottom)
    const mode = await boxOf(page.getByRole('radiogroup', { name: 'Game mode' }))
    expect(side.y).toBeGreaterThan(mode.bottom)
    // Between the Play button and the board's buttons.
    expect(mode.y).toBeGreaterThan(play.bottom)
    expect(ends.bottom).toBeLessThan(steps.y)
    // The timer is at the middle of the board, before a game and during it.
    expect(Math.abs((clock.y + clock.bottom) / 2 - (board.y + board.bottom) / 2)).toBeLessThan(2)
    // Right: the moves, the timer in the middle with the Play button, and the buttons in the bottom
    // corner, on one line.
    const movesBox = await boxOf(page.getByRole('region', { name: 'Moves' }))
    const score = await boxOf(page.getByRole('region', { name: 'Score' }))
    for (const box of [movesBox, clock, play, mode, side, ends, steps, flip]) {
      expect(box.x).toBeGreaterThan(board.right)
      expect(box.right).toBeLessThanOrEqual(width)
    }
    expect(Math.abs(movesBox.y - board.y)).toBeLessThan(2)
    expect(clock.y).toBeGreaterThan(movesBox.bottom)
    expect(play.y).toBeGreaterThan(clock.bottom)
    expect(steps.y).toBeGreaterThan(play.bottom)
    // Left: the rating with the score beside it, over the openings.
    expect(rating.y).toBeGreaterThan(title.bottom)
    expect(score.x).toBeGreaterThan(rating.right)
    expect((await boxOf(page.getByText('Current streak', { exact: true }))).right).toBeLessThanOrEqual(search.right)
    expect(search.y).toBeGreaterThan(Math.max(rating.bottom, score.bottom))
    // The boxes are only a little wider than their numbers, and the Play button is as big as the timer.
    expect(rating.width).toBeLessThan(100)
    expect(clock.width).toBeLessThan(140)
    expect(Math.abs(play.width - clock.width) + Math.abs(play.height - clock.height)).toBeLessThan(1)

    // The ratings open under the box, inside the window.
    await page.getByRole('combobox', { name: 'Stockfish' }).click()
    const list = await boxOf(page.getByRole('listbox', { name: 'Stockfish' }))
    expect(list.y).toBeGreaterThan(rating.bottom - 8)
    expect(list.bottom).toBeLessThan(height)
    await expect(page.getByRole('option', { name: '1500, not beaten' })).toBeInViewport()
    await page.keyboard.press('Escape')

    // The repertoires open under their openings without moving the board's buttons.
    await page.getByRole('button', { name: 'Repertoires' }).click()
    await page.getByRole('button', { name: 'London System' }).click()
    // All, those of each of the two openings, and the two of the London System.
    await expect(page.getByRole('checkbox')).toHaveCount(5)
    expect((await boxOf(page.getByRole('checkbox', { name: /^for blitz/ }))).right).toBeLessThan(board.x)
    expect(Math.abs((await boxOf(page.getByRole('button', { name: 'Flip board' }))).y - flip.y)).toBeLessThan(2)

    await page.getByRole('switch', { name: 'Timer' }).click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    const running = await boxOf(page.getByRole('timer', { name: 'Your clock' }))
    expect(running.height).toBe(clock.height)
    expect(Math.abs(running.y - clock.y)).toBeLessThan(2)

    const from = await centre(page, 'e2')
    const to = await centre(page, 'e4')
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    await page.mouse.up()
    await expect(page.getByRole('button', { name: /^e5, black pawn/ })).toBeVisible()
    await expect(page.getByRole('timer', { name: 'Your clock' })).toHaveText(/^9:5\d$/)

    // The game's rating stands where it was chosen, and nothing has moved.
    await expect(page.getByRole('region', { name: 'Score' })).toHaveCount(0)
    await expect(page.getByRole('img', { name: '1500, not beaten' })).toBeVisible()
    const playing = await boxOf(group)
    for (const side of ['x', 'y', 'right', 'bottom'] as const) expect(Math.abs(playing[side] - board[side])).toBeLessThan(2)
    // The settings open upwards from their button, beside the board.
    await page.getByRole('button', { name: 'Settings' }).click()
    const settings = await boxOf(page.getByRole('dialog', { name: 'Settings' }))
    expect(settings.x).toBeGreaterThan(board.right)
    expect(settings.right).toBeLessThanOrEqual(width)
    expect(settings.y).toBeGreaterThan(title.bottom)
    await expect(page.getByRole('switch', { name: 'Most common moves' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Abort', exact: true }).click()
    // White and Black are gone, and the buttons have not moved, also under the small box.
    await expect(page.getByRole('radiogroup')).toHaveCount(0)
    const asked = page.getByRole('dialog', { name: 'End the game?' })
    const box = await boxOf(asked)
    const under = await boxOf(page.getByRole('group', { name: 'End the game' }))
    expect(Math.abs(under.y - ends.y)).toBeLessThan(1)
    expect(box.bottom).toBeLessThanOrEqual(under.y)
    expect(box.x).toBeGreaterThan(board.right)
    await page.keyboard.press('Escape')
    await expect(asked).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Abort', exact: true })).toBeFocused()

    await page.getByRole('button', { name: 'Resign', exact: true }).click()
    await expect(asked.getByRole('button', { name: 'Cancel' })).toBeVisible()
    await asked.getByRole('button', { name: 'Resign' }).click()
    await expect(page.getByText('You resigned.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open the game' })).toHaveAttribute('href', '#/games/bot/abcdefgh01234567')
    const last = await boxOf(page.getByRole('group', { name: /The game is over/ }))
    expect(Math.abs(last.x - board.x) + Math.abs(last.y - board.y) + Math.abs(last.width - board.width)).toBeLessThan(2)
  })
}

test('a casual game shows the most common moves on the left and Take back on the right', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await stubApi(page, 'connected')
  await page.route('**/api/training/bot-games**', (route) => route.fulfill({ json: {
    game: {
      id: 7, ownerSide: 'white', rating: 1500, minutes: 10, timed: false, openings: [], phase: 'owner_to_move', ply: 2,
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'],
      namedOpenings: [], ownerMs: 600_000, clockRunning: false, casual: true, ending: null, result: null, storedGameId: null,
    },
    ratings: [], repertoires: [],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      standardMinutes: 10, maxMinutes: 180, winsToBeat: 5, maxOpenings: 50,
    },
  } }))
  await page.route('**/api/explorer/lichess?**', (route) => route.fulfill({ json: {
    opening: null, results: { white: 700, draws: 100, black: 400 }, topGames: [], fetchedAt: '2026-12-09T10:00:00Z', stale: false,
    moves: [['g1f3', 'Nf3'], ['f1c4', 'Bc4'], ['b1c3', 'Nc3'], ['f2f4', 'f4'], ['d2d4', 'd4']]
      .map(([uci, san]) => ({ uci, san, averageRating: 1700, results: { white: 140, draws: 20, black: 80 } })),
  } }))
  await page.goto('/#/training/thinking/play')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Most common moves' }).click()
  await page.keyboard.press('Escape')
  const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Play against Stockfish' }))
  const board = await boxOf(page.getByRole('group', { name: /^Play against Stockfish: you play white/ }))
  const listed = await boxOf(page.getByRole('button', { name: 'Play Nf3' }))
  const takeBack = await boxOf(page.getByRole('button', { name: 'Take back' }))
  const ends = await boxOf(page.getByRole('group', { name: 'End the game' }))
  expect(listed.y).toBeGreaterThan(title.bottom)
  expect(listed.right).toBeLessThan(board.x)
  expect(takeBack.x).toBeGreaterThan(board.right)
  expect(ends.y).toBeGreaterThan(takeBack.bottom)
  // The buttons keep their places while the hint goes from the piece to the move.
  await page.route('**/api/training/bot-games/7/hints/2', (route) => route.fulfill({ json: { move: 'g1f3' } }))
  await page.getByRole('button', { name: 'Hint' }).click()
  await page.getByRole('button', { name: 'Show move' }).click()
  await expect(page.getByTestId('best-move-arrow')).toBeVisible()
  const after = await boxOf(page.getByRole('button', { name: 'Take back' }))
  expect(Math.abs(after.x - takeBack.x) + Math.abs(after.y - takeBack.y) + Math.abs(after.width - takeBack.width)).toBeLessThan(1)
  expect(ends.bottom).toBeLessThan(board.bottom)
})
