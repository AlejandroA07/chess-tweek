import { expect, test, type Page } from '@playwright/test'
import { stubApi } from './api'

// Every puzzle has the board as tall as the window, what the page says about it to the left, and
// the questions to ask before a move to the right (docs/specs/puzzle-questions.md).

const FEN = 'r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1'

async function openPuzzle(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await stubApi(page, 'connected')
  await page.route('**/api/training/puzzles/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/random/attempts')) {
      return route.fulfill({ status: 201, json: {
        attemptId: 7, puzzleId: 42, externalId: 'lDWH9', positionFen: FEN, setupMove: 'g7g8', rating: 1536,
        ownerMoves: 2, fastSolveLimitMillis: 30_000, currentList: null,
      } })
    }
    if (path.endsWith('/reveal')) {
      return route.fulfill({ json: { remainingMoves: ['d2d8', 'a8d8', 'd1d8'], completion: {
        previousList: 'retiring', list: 'hard_to_solve', successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false,
        elapsedMillis: 4_200, fastSolveLimitMillis: 30_000, gameUrl: 'https://lichess.org/abcdefgh', themes: ['backRankMate', 'short'],
      } } })
    }
    return route.fulfill({ json: { categories: [] } })
  })
  await page.goto('/#/puzzles/random')
  await expect(page.getByRole('heading', { name: 'White to move' })).toBeVisible()
}

const box = async (page: Page, name: string) => {
  const found = await page.getByRole(name === 'board' ? 'group' : 'region', { name: name === 'board' ? /^Puzzle / : name }).boundingBox()
  if (found === null) throw new Error(`${name} is not on the page`)
  return found
}
const QUESTIONS = 'Questions before you move'

for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
  test(`a puzzle fits one screen between its columns, at ${width} by ${height}`, async ({ page }) => {
    await openPuzzle(page, width, height)
    const board = await box(page, 'board')
    const questions = await box(page, QUESTIONS)
    expect(Math.abs(board.width - board.height)).toBeLessThan(2)
    expect(board.y + board.height).toBeLessThanOrEqual(height)
    expect(questions.x).toBeGreaterThan(board.x + board.width)
    expect(Math.abs(questions.height - board.height)).toBeLessThan(2)
    for (const name of ['Hint', 'Show solution', 'Next move']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
    }

    // Folding leaves the board where it is, also on the next visit.
    await page.getByRole('button', { name: QUESTIONS }).click()
    await expect(page.getByText('Which checks do I have, even the ones that look silly?')).toHaveCount(0)
    expect(await box(page, 'board')).toEqual(board)
    await page.reload()
    await expect(page.getByRole('button', { name: QUESTIONS })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: QUESTIONS }).click()

    // The result is longer than the column; the way on stays in sight.
    await page.getByRole('button', { name: 'Show solution' }).click()
    await expect(page.getByText('Moved from Retiring to Hard to Solve.')).toBeInViewport()
    await expect(page.getByRole('button', { name: 'Next puzzle' })).toBeInViewport({ ratio: 1 })
    expect(await box(page, 'board')).toEqual(board)
  })
}

for (const width of [1000, 390]) {
  test(`the columns go beside or under the board without overlapping, at ${width} pixels`, async ({ page }) => {
    await openPuzzle(page, width, 800)
    const board = await box(page, 'board')
    const hint = await page.getByRole('button', { name: 'Hint', exact: true }).boundingBox()
    const questions = await box(page, QUESTIONS)
    if (hint === null) throw new Error('Hint is not on the page')
    expect(questions.y).toBeGreaterThan(hint.y + hint.height)
    if (width === 390) expect(hint.y).toBeGreaterThan(board.y + board.height)
    else expect(hint.x).toBeGreaterThan(board.x + board.width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Before I move' }).click()
    await expect(page.getByText('Is the square I am moving to safe?')).toHaveCount(0)
  })
}
