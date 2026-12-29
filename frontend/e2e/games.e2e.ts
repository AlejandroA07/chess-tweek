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
  analysis: { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null, puzzlesSolved: false },
}

test('a click anywhere on a game card opens the game, except on its star and Delete', async ({ page }) => {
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

  await card.getByRole('button', { name: 'Delete game against Rival' }).click()
  await card.getByRole('button', { name: 'Keep game' }).click()
  await expect(page).toHaveURL(/#\/games\/all$/)

  // A plain mouse click on the card's text, where no control is drawn.
  const text = await card.getByText('5+3 Blitz').boundingBox()
  if (text === null) throw new Error('The card is not on screen')
  await page.mouse.click(text.x + text.width / 2, text.y + text.height / 2)
  await expect(page).toHaveURL(/#\/games\/lichess\/game0001$/)
  await expect(page.getByRole('link', { name: 'Back to All Games' })).toBeVisible()
})

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
/** 2. Ke2 instead of 2. Nf3, as the analysis stores it. */
const JUDGED = {
  ply: 3, san: 'Ke2', uci: 'e1e2', fenBefore: AFTER_E5, phase: 'opening', pass: 'deep', label: 'mistake', mateEvent: 'none',
  playedBest: false, bestMove: 'g1f3', bestMoveSan: 'Nf3', expectedBefore: 1100, expectedAfter: 700, loss: 400, afterTerminal: 'none',
  before: [{ move: 'g1f3', moveSan: 'Nf3', cp: 30, mate: null, win: 200, draw: 700, loss: 100, pv: ['g1f3', 'b8c6', 'f1b5'], pvSan: ['Nf3', 'Nc6', 'Bb5'] }],
  after: [{ move: 'g8f6', moveSan: 'Nf6', cp: 90, mate: null, win: 400, draw: 500, loss: 100, pv: ['g8f6', 'b1c3', 'b8c6'], pvSan: ['Nf6', 'Nc3', 'Nc6'] }],
  tactics: [], positional: null,
}
const VERSION = { id: 12, completedAt: '2026-11-14T12:02:00Z', currentProfile: true }

test('Test mode plays the game to its puzzle and passes once it is solved', async ({ page }) => {
  const counts = { moves: 0, inaccuracies: 0, mistakes: 0, blunders: 0, averageLoss: 0, averageCentipawnLoss: 0 }
  let solved = false
  await stubApi(page, 'connected')
  await page.route('**/api/games/lichess/game0001/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/notes')) return route.fulfill({ json: { notes: [] } })
    if (path.endsWith('/repertoire-check')) return route.fulfill({ json: { departure: null } })
    return route.fulfill({
      json: {
        game: { ...GAME, analysis: { ...GAME.analysis, status: 'analyzed', puzzlesSolved: solved, myMoves: { ...VERSION, ...counts } } },
        initialFen: START,
        plies: [
          { ply: 1, color: 'white', san: 'e4', uci: 'e2e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' },
          { ply: 2, color: 'black', san: 'e5', uci: 'e7e5', fen: AFTER_E5 },
          { ply: 3, color: 'white', san: 'Ke2', uci: 'e1e2', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPPKPPP/RNBQ1BNR b kq - 1 2' },
        ],
        openings: [], phases: null, lowClocks: [], myMoves: VERSION, opponentMoves: null,
        selected: {
          side: 'my_moves', versionId: 12, analyzedColor: 'white', engineName: 'Stockfish', quickNodes: 1, deepNodes: 2,
          completedAt: VERSION.completedAt, currentProfile: true, evaluations: [], moves: [JUDGED],
          statistics: { ...counts, byPhase: { opening: counts, middlegame: counts, endgame: counts } },
        },
      },
    })
  })
  const sourceGame = { source: 'lichess', gameId: 'game0001', ply: 3 }
  await page.route('**/api/training/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/puzzles')) return route.fulfill({ json: { puzzles: [{ id: 5, ply: 3, list: null }] } })
    if (path.endsWith('/runs')) return route.fulfill({ status: 201, json: { runId: 7, total: 1 } })
    if (path.endsWith('/moves')) {
      solved = true
      return route.fulfill({
        json: {
          outcome: 'solved', wrongMoves: 0, opponentReply: null,
          completion: {
            previousList: null, list: 'retiring', successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false,
            elapsedMillis: 3000, fastSolveLimitMillis: 20000, sourceGame,
          },
        },
      })
    }
    if (solved) {
      return route.fulfill({ json: { attempt: null, position: 1, total: 1, result: { solved: 1, passed: true } } })
    }
    return route.fulfill({
      json: {
        position: 1, total: 1, result: null,
        attempt: {
          attemptId: 9, positionFen: AFTER_E5, previousMove: 'e7e5', ownerMoves: 1, fastSolveLimitMillis: 20000, currentList: null,
          puzzle: {
            id: 5, label: 'mistake', phase: 'opening', openingFamily: null, openingName: null, tactics: [], sourceGame,
            gamePlayedAt: GAME.playedAt,
          },
        },
      },
    })
  })
  await page.goto('/#/games/lichess/game0001')

  await page.getByRole('button', { name: 'Test mode: 1 puzzle' }).click()
  await expect(page.getByRole('heading', { name: 'White to move' })).toBeVisible()
  await page.getByRole('button', { name: /^g1, white/ }).click()
  await page.getByRole('button', { name: /^f3,/ }).click()
  await page.getByRole('button', { name: 'Show me why' }).click()
  await expect(page.getByText('You played 2. Ke2.')).toBeVisible()
  // It plays by itself, on a board that fits beside its bar.
  await expect(page.getByText('After 2. Ke2:')).toBeVisible()
  const why = page.getByRole('region', { name: 'Show me why' })
  await why.getByRole('button', { name: 'Last position' }).click()
  await expect(why.getByRole('heading', { name: 'With the best move' })).toBeVisible()
  await expect(why.getByText(/The analysis found no tactic here/)).toBeVisible()
  const [bar, board] = [await page.getByTestId('evaluation-bar').boundingBox(), await page.getByRole('img', { name: /Bb5/ }).boundingBox()]
  expect(Math.abs(bar!.height - board!.height)).toBeLessThan(4)
  expect(bar!.width).toBeGreaterThan(20)
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(board!.x)
  // Its words are left of the board, which stays whole in the window.
  const words = await why.boundingBox()
  expect(words!.x + words!.width).toBeLessThanOrEqual(bar!.x)
  const [close, next] = [await why.getByRole('button', { name: 'Back to the puzzle' }).boundingBox(), await page.getByRole('button', { name: 'Continue' }).boundingBox()]
  expect(close!.y + close!.height).toBeLessThanOrEqual(next!.y)
  expect(board!.y + board!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Test passed' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to the review' }).click()
  await expect(page.getByText('Puzzles solved', { exact: true })).toBeVisible()
})
