import { expect, test, type Page } from '@playwright/test'
import { stubApi } from './api'

/** Guided Game with no saved games, ready for White's first move; the start request is recorded. */
async function openGuidedGame(page: Page) {
  await stubApi(page, 'connected')
  await page.route('**/api/training/guided-game/games', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { games: [], ratings: { lowest: 1320, highest: 3190, standard: 1500 } } })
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
