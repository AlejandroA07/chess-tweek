import { expect, test } from '@playwright/test'
import { stubApi } from './api'

test('a first start without Lichess asks to connect', async ({ page }) => {
  await stubApi(page, 'disconnected')
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Connect your Lichess account' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Connect Lichess' })).toBeEnabled()
})

test('the connected owner reaches every destination from the header', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.goto('/')
  await expect(page.getByText('Connected as')).toContainText('ChessOwner')

  const header = page.getByRole('navigation', { name: 'Primary' })
  const destinations: [string, string][] = [
    ['Training', 'Training Dashboard'],
    ['Games', 'Games Dashboard'],
    ['Puzzles', 'Puzzles Dashboard'],
    ['Openings', 'Openings Dashboard'],
    ['Admin', 'Admin'],
    ['Dashboard', 'Dashboard'],
  ]
  for (const [link, title] of destinations) {
    await header.getByRole('link', { name: link, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  }
})

test('a retired Training address opens its replacement', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.goto('/#/training/thinking/loop')
  await expect(page.getByRole('heading', { level: 1, name: 'Openings Puzzles' })).toBeVisible()
})

test('the Dashboard loads without the code of the other pages', async ({ page }) => {
  // Each page's code arrives the first time it opens (docs/dev/2026-12-14-code-splitting.md).
  const scripts: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname)
  })
  await stubApi(page, 'connected')
  await page.goto('/')
  await expect(page.getByText('Connected as')).toBeVisible()
  expect(scripts.some((script) => script.includes('ChessBoard'))).toBe(false)
  expect(scripts.some((script) => script.includes('PuzzleTraining'))).toBe(false)

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Puzzles', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Puzzles Dashboard' })).toBeVisible()
  expect(scripts.some((script) => script.includes('PuzzleTraining'))).toBe(true)
})
