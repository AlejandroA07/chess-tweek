import { expect, test } from '@playwright/test'
import { stubApi } from './api'

test('the very first start opens the app without asking anything', async ({ page }) => {
  await stubApi(page, 'disconnected', 'missing')
  const created = page.waitForRequest((request) => request.url().endsWith('/api/profile') && request.method() === 'POST')
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  expect((await created).postDataJSON()).toEqual({ displayName: 'Player' })
})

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
  // The title comes from the shell; the content proves the page's own code loaded and rendered.
  const cards = page.getByRole('link', { name: /^Open / }).first()
  const destinations: [string, string, typeof cards][] = [
    ['Practice', 'Practice Dashboard', cards],
    ['Games', 'Games Dashboard', cards],
    ['Puzzles', 'Puzzles Dashboard', cards],
    ['Openings', 'Openings Dashboard', cards],
    ['Settings', 'Settings', page.getByRole('heading', { level: 2, name: 'Stockfish' })],
    ['Dashboard', 'Dashboard', cards],
  ]
  for (const [link, title, content] of destinations) {
    await header.getByRole('link', { name: link, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
    await expect(content).toBeVisible()
    await expect(page.getByText('Opening the page…')).toHaveCount(0)
  }
})

test('without Lichess, every destination opens with the local profile', async ({ page }) => {
  await stubApi(page, 'disconnected')
  await page.goto('/')
  // Lichess is offered, not required.
  await expect(page.getByRole('heading', { name: 'Connect your Lichess account' })).toBeVisible()

  const header = page.getByRole('navigation', { name: 'Primary' })
  const cards = page.getByRole('link', { name: /^Open / }).first()
  for (const [link, title] of [
    ['Practice', 'Practice Dashboard'],
    ['Games', 'Games Dashboard'],
    ['Puzzles', 'Puzzles Dashboard'],
    ['Openings', 'Openings Dashboard'],
  ] as const) {
    await header.getByRole('link', { name: link, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
    await expect(cards).toBeVisible()
  }

  // Settings opens with what is set up, then its local sections. Getting games stays, with
  // Chess.com offered and Lichess saying what it needs (owner decision 22).
  await header.getByRole('link', { name: 'Settings', exact: true }).click()
  const status = page.getByRole('region', { name: 'What is set up' })
  await expect(status).toContainText('LichessNot connected')
  await expect(page.getByRole('heading', { level: 2, name: 'Your account' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Stockfish' })).toBeVisible()
  const getGames = page.getByRole('region', { name: 'Get games' })
  await expect(getGames).toContainText('Getting Lichess games needs Lichess. Connect it above.')
  await expect(getGames.getByRole('button', { name: 'Get Chess.com Games' })).toBeVisible()
  await expect(getGames.getByRole('button', { name: 'Get Lichess Games' })).toHaveCount(0)
})

test('the old Admin address opens Settings', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.goto('/#/admin')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/#\/settings$/)
})

test('a removed Practice address opens the Practice Dashboard', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.goto('/#/training/thinking/loop')
  await expect(page.getByRole('heading', { level: 1, name: 'Practice Dashboard' })).toBeVisible()
})

test('the Dashboard shows when the Lichess rating was last updated', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.goto('/')
  const lichess = page.getByRole('group', { name: 'Lichess Rapid rating' })
  await expect(lichess).toContainText('1,902')
  await expect(lichess.getByRole('time')).toHaveAttribute('datetime', '2026-12-17T12:00:00Z')
  await expect(lichess).toContainText(/Updated \d{1,2} Dec 2026, \d{2}:\d{2}/)
  // Chess.com's rating could not be loaded here, so it has no time.
  const chessCom = page.getByRole('group', { name: 'Chess.com Rapid rating' })
  await expect(chessCom).toContainText('Could not be loaded')
  await expect(chessCom.getByRole('time')).toHaveCount(0)
})

test('the Dashboard loads without the code of the other pages', async ({ page }) => {
  // Each page's code arrives the first time it opens, loaded with React.lazy.
  const scripts: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname)
  })
  await stubApi(page, 'connected')
  await page.goto('/')
  await expect(page.getByText('Connected as')).toBeVisible()
  expect(scripts.some((script) => script.includes('PuzzleTraining'))).toBe(false)

  const puzzlesCode = page.waitForRequest(/\/assets\/PuzzleTraining-[^/]*\.js$/, { timeout: 10_000 })
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Puzzles', exact: true }).click()
  await puzzlesCode
  await expect(page.getByRole('heading', { level: 1, name: 'Puzzles Dashboard' })).toBeVisible()
})

test('the header keeps every destination in one row at every width that shows them', async ({ page }) => {
  await stubApi(page, 'disconnected')
  for (const width of [1100, 1279, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/#/imported')
    const links = page.getByRole('navigation', { name: 'Primary' }).locator('ul > li > a')
    await expect(links.last()).toBeVisible()
    const tops = await links.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top))
    expect(new Set(tops).size, `rows at ${width}px`).toBe(1)
  }
})

test('every page has the one dark theme, with links that stand out on it', async ({ page }) => {
  await stubApi(page, 'connected')
  for (const address of ['dashboard', 'training/thinking', 'games', 'puzzles', 'openings', 'imported', 'settings']) {
    await page.goto(`/#/${address}`)
    await expect(page.getByRole('banner')).toHaveCSS('background-color', 'rgb(56, 43, 35)')
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(23, 18, 15)')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
    // A link no page styles must not fall back to the browser's blue.
    const plain = await page.evaluate(() => {
      const link = document.body.appendChild(document.createElement('a'))
      link.href = '#'
      const { color } = getComputedStyle(link)
      link.remove()
      return color
    })
    expect(plain).toBe('rgb(240, 184, 144)')
  }
})
