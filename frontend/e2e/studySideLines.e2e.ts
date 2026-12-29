import { expect, test } from '@playwright/test'
import { stubApi } from './api'

// A study's side lines in the Explorer: folded under the chapter until opened (docs/specs/study-side-lines.md).

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const STUDY = {
  id: 'AbCd1234', name: 'A study', author: null, chapters: 1, sideLines: 1, sideLinesLeftOut: 0,
  fetchedAt: '2026-12-26T10:00:00Z', url: 'https://lichess.org/study/AbCd1234',
}
const ANSWERS: Record<string, unknown> = {
  '/api/explorer/line': { start: START, moves: [], fen: START },
  '/api/explorer/notes': { note: null },
  '/api/study/sources/at': { chapterCount: 1, matches: [{
    study: STUDY, chapterIndex: 0, chapterName: 'First moves', chapterUrl: 'https://lichess.org/study/AbCd1234/AbCdEfGh', start: START,
    main: { ply: 0, comment: null, next: ['e4'] }, sideLineCount: 1,
    sideLines: [{ line: 1, branchPly: 0, firstSan: 'd4', at: { ply: 0, comment: null, next: ['d4', 'd5'] } }],
  }] },
}

for (const width of [1280, 1000, 390]) {
  test(`side lines stay folded until opened, at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await stubApi(page, 'disconnected')
    await page.route('**/api/**', async (route) => {
      const body = ANSWERS[new URL(route.request().url()).pathname]
      return body === undefined ? route.fallback() : route.fulfill({ json: body })
    })
    // The address of the old Explorer opens the new one.
    await page.goto('/#/openings/explore')
    await expect(page).toHaveURL(/#\/training\/explorer$/)

    const panel = page.getByRole('region', { name: 'Studies and notes' })
    await panel.getByRole('button', { name: '1 study covers this position' }).click()
    await expect(panel.getByText('Main line', { exact: true })).toBeVisible()
    await expect(panel.getByText('Side line 1. d4', { exact: true })).toBeHidden()
    await panel.getByText('1 side line', { exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(panel.getByText('Side line 1. d4', { exact: true })).toBeVisible()
    await expect(panel.getByText('It starts here with d4 d5.')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
