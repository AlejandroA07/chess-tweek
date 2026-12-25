import { expect, test } from '@playwright/test'
import { stubApi } from './api'

const GAME = {
  id: 'game0001',
  source: 'lichess',
  playedAt: '2026-11-13T10:00:00Z',
  result: 'win',
  ownerColor: 'white',
  ownerRating: 1800,
  ownerRatingChange: 8,
  opponent: { type: 'human', name: 'Rival', rating: 1750, title: null, aiLevel: null },
  speed: 'blitz',
  rated: true,
  variant: 'standard',
  timeControl: { initialSeconds: 300, incrementSeconds: 3, daysPerTurn: null, label: '5+3' },
  opening: { eco: 'C20', name: "King's Pawn Game" },
  moves: 34,
  analysis: { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null },
}

test('a click anywhere on a game card opens the game, except on its star', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.route('**/api/games?**', (route) =>
    route.fulfill({ json: { total: 1, offset: 0, limit: 50, games: [GAME] } }))
  await page.route('**/api/games/favorites', (route) => route.fulfill({ json: { games: [] } }))
  await page.route('**/api/games/lichess/game0001/favorite', (route) => route.fulfill({ status: 204 }))
  await page.goto('/#/games/all')

  const card = page.getByRole('article', { name: 'Win against Rival' })
  const star = card.getByRole('button', { name: 'Favorite: game against Rival' })
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/#\/games\/all$/)

  // A plain mouse click on the card's text, where no control is drawn.
  const text = await card.getByText('5+3 Blitz').boundingBox()
  if (text === null) throw new Error('The card is not on screen')
  await page.mouse.click(text.x + text.width / 2, text.y + text.height / 2)
  await expect(page).toHaveURL(/#\/games\/lichess\/game0001$/)
  await expect(page.getByRole('link', { name: 'Back to All Games' })).toBeVisible()
})
