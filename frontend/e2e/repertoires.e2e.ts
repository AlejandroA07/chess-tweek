import { expect, test, type Page } from '@playwright/test'
import { stubApi } from './api'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const STEPS: Record<string, { san: string; fen: string }> = {
  e2e4: { san: 'e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' },
  c7c6: { san: 'c6', fen: 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2' },
  d2d4: { san: 'd4', fen: 'rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 2' },
}

function played(ucis: string[]) {
  return ucis.map((uci, index) => ({
    uci, ...STEPS[uci], from: index === 0 ? START : STEPS[ucis[index - 1]].fen,
  }))
}

function detail(title: object, ucis: string[]) {
  return {
    repertoire: { id: 5, ...title, color: 'black', startMoves: [], moveCount: ucis.length, coverageTarget: 1000, updatedAt: '2026-12-27T10:00:00Z' },
    startFen: START, startUci: [],
    moves: played(ucis).map((move, index) => ({ from: move.from, uci: move.uci, san: move.san, to: move.fen, ownerMove: index % 2 === 1 })),
  }
}

async function play(page: Page, from: string, to: string) {
  await page.locator(`[data-square="${from}"]`).click()
  await page.locator(`[data-square="${to}"]`).click()
}

for (const width of [1280, 390]) {
  test(`a repertoire is made on the board, connected to an opening, extended and trained, at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    let saved: ReturnType<typeof detail> | null = null
    await stubApi(page, 'disconnected')
    await page.route('**/api/explorer/notes?**', (route) => route.fulfill({ json: { note: null } }))
    await page.route('**/api/explorer/line?**', (route) => {
      const moves = new URL(route.request().url()).searchParams.get('moves') ?? ''
      const steps = played(moves === '' ? [] : moves.split(','))
      return route.fulfill({ json: {
        start: START, moves: steps.map(({ uci, san, fen }) => ({ uci, san, fen })), fen: steps.at(-1)?.fen ?? START,
        opening: steps.length === 0 ? null : steps.length === 1 ? "King's Pawn Game" : 'Caro-Kann Defense',
      } })
    })
    await page.route('**/api/repertoires', (route) => {
      if (route.request().method() !== 'POST') return route.fulfill({ json: { repertoires: saved === null ? [] : [saved.repertoire], limit: 50 } })
      const { name, subname, note, moves } = route.request().postDataJSON() as { name: string; subname: string; note: string; moves: string[] }
      saved = detail({ name, subname, note }, moves)
      return route.fulfill({ status: 201, json: saved })
    })
    await page.route('**/api/repertoires/5', (route) => route.fulfill({ json: saved }))
    await page.route('**/api/repertoires/5/moves', (route) => {
      const { line } = route.request().postDataJSON() as { line: string[] }
      saved = detail(saved!.repertoire, line)
      return route.fulfill({ json: saved })
    })

    let cards = [{ key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', line: [], variations: [], studies: [], repertoires: [] as number[] }]
    await page.route('**/api/openings/cards', (route) => {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON() as { cards: typeof cards }
        cards = body.cards.map((card) => ({ ...card, line: [] }))
      }
      return route.fulfill({ json: { cards } })
    })

    await page.goto('/#/openings/repertoires')
    await expect(page.getByRole('heading', { name: 'Starting position' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save repertoire' })).toHaveCount(0)
    await play(page, 'e2', 'e4')
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue("King's Pawn Game")
    await play(page, 'c7', 'c6')
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Caro-Kann Defense')
    await page.getByRole('radio', { name: 'Black' }).check()
    await page.getByLabel('Your subname (optional)').fill('for blitz')
    await page.getByLabel('Note (optional)').fill('Play fast.')
    await page.screenshot({ path: test.info().outputPath(`new-${width}.png`), fullPage: true })
    await page.getByRole('button', { name: 'Save repertoire' }).click()

    // Without an opening it waits in its own section, until the owner connects it.
    await expect(page.getByText('Saved Caro-Kann Defense (for blitz).')).toBeVisible()
    await page.getByRole('combobox', { name: 'Connect Caro-Kann Defense (for blitz) to an opening' }).selectOption('Caro-Kann_Defense')
    await expect(page.getByRole('button', { name: 'No opening chosen' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Caro-Kann Defense', exact: true }).click()
    await page.screenshot({ path: test.info().outputPath(`library-${width}.png`), fullPage: true })

    // Its own page adds a move.
    await page.getByRole('link', { name: 'Edit Caro-Kann Defense (for blitz)' }).click()
    await expect(page).toHaveURL(/#\/openings\/repertoires\/5$/)
    await page.getByRole('button', { name: '1. e4' }).click()
    await page.getByRole('button', { name: '1… c6' }).click()
    await play(page, 'd2', 'd4')
    await page.getByRole('button', { name: 'Save 2. d4' }).click()
    await expect(page.getByRole('button', { name: 'Delete 2. d4' })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`saved-${width}.png`), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

    // Training plays the saved moves: White replies, and a wrong answer is corrected.
    await page.getByRole('link', { name: 'Back to Repertoires' }).click()
    await page.getByRole('link', { name: 'Train all repertoires of Caro-Kann Defense' }).click()
    await expect(page.getByText('Your move.', { exact: true })).toBeVisible()
    await play(page, 'e7', 'e5')
    await expect(page.getByText('That is not your Caro-Kann Defense. The right move is 1… c6.')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`train-${width}.png`), fullPage: true })
    await play(page, 'c7', 'c6')
    await expect(page.getByText('Every line is finished: 1 of 1.')).toBeVisible()
    // The round is still there after a reload.
    await page.reload()
    await expect(page.getByText('You play Black. 1 of 1 line finished.')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`finished-${width}.png`), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
}
