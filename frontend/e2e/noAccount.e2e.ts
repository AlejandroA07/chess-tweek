import { expect, test, type Page } from '@playwright/test'
import { stubApi } from './api'

// Every feature with neither Lichess nor Chess.com linked (docs/specs/no-account-needed.md). The
// answers are the ones a new, empty copy of the app gave on 2026-12-25, with a benchmark run.

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const LISTS = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring', 'mastered'].map((list) => ({ list, puzzles: 0 }))
const LONDON = { id: 1, name: 'London System', subname: '', note: '', color: 'white', startMoves: [], moveCount: 1, coverageTarget: 1000, updatedAt: '2026-12-25T13:35:52Z' }
const RATINGS = ['rapid', 'blitz', 'bullet', 'classical'].map((speed) => ({ speed, gamesCounted: 0, latestChange: null, points: [] }))
const NOT_CONNECTED = { status: 401, json: { error: 'not_connected' } }

const EMPTY_COPY: Record<string, unknown> = {
  '/api/chesscom/player': { username: null },
  '/api/games': { total: 0, offset: 0, limit: 50, games: [] },
  '/api/games/favorites': { games: [] },
  '/api/dashboard/rating-context': {
    ratings: RATINGS,
    botRecord: { wins: 0, draws: 0, losses: 0, games: 0, lowestRating: null, highestRating: null, groups: [] },
  },
  '/api/training/puzzles/repetition': { lists: LISTS },
  '/api/training/own-puzzles': {
    newPuzzles: 0, newBySource: { lichess: 0, chesscom: 0, bot: 0 }, discarded: 0, lists: LISTS,
    groups: { total: 0, openings: [], phases: [], tactics: [] },
  },
  '/api/training/guided-game/games': { ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: [] },
  '/api/training/guided-game/start-games': { recent: [], favorites: [] },
  '/api/training/bot-games': {
    game: null, ratings: [], repertoires: [{ id: 1, name: 'London System', botSide: 'white' }],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      minutes: [3, 5, 10, 15, 30, 60], standardMinutes: 10, winsToBeat: 5, maxOpenings: 50,
    },
  },
  '/api/explorer/line': { start: START, moves: [], fen: START },
  '/api/explorer/notes': { note: null },
  '/api/study/sources/at': { matches: [], chapterCount: 0 },
  '/api/explorer/masters': {
    opening: null, results: { white: 6, draws: 3, black: 1 }, topGames: [], fetchedAt: '2026-12-25T13:36:03Z', stale: false,
    moves: [{ uci: 'e2e4', san: 'e4', averageRating: 2400, results: { white: 6, draws: 3, black: 1 } }],
  },
  '/api/explorer/my-games': { results: { white: 0, draws: 0, black: 0 }, moves: [], recentGames: [] },
  '/api/openings/cards': { cards: [] },
  '/api/repertoires': { repertoires: [LONDON], limit: 50 },
  '/api/repertoires/1': {
    repertoire: LONDON, startFen: START, startUci: [],
    moves: [{ from: START, uci: 'd2d4', san: 'd4', to: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1', ownerMove: true }],
  },
}

async function openWithoutAccounts(page: Page, address: string) {
  await stubApi(page, 'disconnected')
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/explorer/lichess' || path.endsWith('/coverage')) return route.fulfill(NOT_CONNECTED)
    const body = route.request().method() === 'GET' ? EMPTY_COPY[path] : undefined
    return body === undefined ? route.fallback() : route.fulfill({ json: body })
  })
  await page.goto(`/#/${address}`)
}

/** Nothing on the page asks for an account. */
async function expectNoAccountAsked(page: Page) {
  await expect(page.getByText(/Connect (your )?Lichess|Sign in|Needs? Lichess|could not be loaded|could not be opened/i)).toHaveCount(0)
}

// Features that work whole: what proves each is ready to use.
const WHOLE: [feature: string, address: string, ready: (page: Page) => ReturnType<Page['getByText']>][] = [
  ['Play Stockfish', 'training/thinking/play', (page) => page.getByRole('button', { name: /^Start/ })],
  ['Guided Reasoning', 'training/thinking/guided', (page) => page.getByRole('heading', { level: 1, name: 'Guided Reasoning' })],
  ['All Games', 'games/all', (page) => page.getByText('or finish one in Play Stockfish', { exact: false })],
  ['Bot Games', 'games/bot', (page) => page.getByText('A game appears here once you finish it in Play Stockfish.')],
  ['Practice Games', 'games/practice', (page) => page.getByRole('heading', { level: 1, name: 'Practice Games' })],
  ['Own Puzzles', 'puzzles/own', (page) => page.getByText(/becomes an Own Puzzle/)],
  ['Repetition', 'puzzles/repetition', (page) => page.getByText('Hard to Solve').first()],
  ['Masters explorer', 'openings/explore', (page) => page.getByRole('button', { name: 'Play e4' })],
  ['Repertoires', 'openings/repertoires', (page) => page.getByRole('button', { name: 'No opening chosen' })],
]
for (const [feature, address, ready] of WHOLE) {
  test(`${feature} works with no linked account`, async ({ page }) => {
    await openWithoutAccounts(page, address)
    await expect(ready(page)).toBeVisible()
    await expectNoAccountAsked(page)
  })
}

test('the explorer keeps Masters and my games, and says that Lichess games need Lichess', async ({ page }) => {
  await openWithoutAccounts(page, 'openings/explore')
  await page.getByText('Lichess', { exact: true }).click()
  await expect(page.getByText('Needs Lichess. Connect it in Settings.')).toBeVisible()
  await page.getByText('My games', { exact: true }).click()
  await expect(page.getByText('None of your stored games reached this position.')).toBeVisible()
  await expect(page.getByText('Needs Lichess.')).toHaveCount(0)
})

test('a repertoire opens, and only its coverage and Lichess games need Lichess', async ({ page }) => {
  await openWithoutAccounts(page, 'openings/repertoires/1')
  await expect(page.getByText('Your move: you play')).toBeVisible()
  await expect(page.getByText('Needs Lichess. Connect it in Settings.')).toBeVisible()
  await page.getByRole('button', { name: 'Check coverage' }).click()
  await expect(page.getByText('Checking coverage needs Lichess. Connect it in Settings.')).toBeVisible()
})

test('Practice positions says that Stockfish replies without Lichess', async ({ page }) => {
  await openWithoutAccounts(page, 'training/thinking/game')
  await expect(page.getByText('Needs Lichess. Connect it in Settings.')).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('switch', { name: 'Autoreplay' }).click()
  await expect(page.getByText('Stockfish plays every reply until Lichess is connected.')).toBeVisible()
  await expect(page.getByText('Play your first move on the board to start.')).toBeVisible()
})

test('Settings shows your account and rating first, with Lichess and Chess.com as optional links', async ({ page }) => {
  await openWithoutAccounts(page, 'settings')
  const headings = page.getByRole('main').getByRole('heading', { level: 2 })
  await expect(headings.nth(1)).toHaveText('Your account')
  await expect(headings.nth(2)).toHaveText('Your rating')
  await expect(headings.nth(3)).toHaveText('Connect your Lichess account')
  await expect(headings.nth(4)).toHaveText('Chess.com account')
  await expect(page.getByText('Linked account (optional)')).toHaveCount(2)
})
