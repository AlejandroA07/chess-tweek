import { expect, test, type Page } from '@playwright/test'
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

test('the title, the board and the way back share the top line in a wide window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGuidedGame(page)
  const box = async (locator: ReturnType<Page['locator']>) => {
    const found = await locator.boundingBox()
    if (found === null) throw new Error('Not on screen')
    return found
  }
  const title = await box(page.getByRole('heading', { level: 1, name: 'Practice positions' }))
  const board = await box(page.locator('[data-active-board]'))
  const back = await box(page.getByRole('link', { name: 'Back to Training dashboard' }))
  const replies = await box(page.getByRole('region', { name: 'Your opponent’s replies' }))

  expect(Math.abs(board.y - title.y)).toBeLessThan(2)
  expect(Math.abs(back.y - title.y)).toBeLessThan(2)
  expect(title.x + title.width).toBeLessThan(board.x)
  expect(back.x).toBeGreaterThan(board.x + board.width)
  expect(replies.y).toBeGreaterThan(back.y + back.height)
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
