import { expect, test } from '@playwright/test'
import { stubApi } from './api'

const CATEGORIES = [
  { kind: 'opening-family', key: 'London_System', name: 'London System', parentKey: null, group: 'Openings', puzzles: 30 },
  { kind: 'opening-family', key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', parentKey: null, group: 'Openings', puzzles: 4321 },
  {
    kind: 'opening-variation', key: 'Queens_Pawn_Game_London_System', name: "Queen's Pawn Game London System",
    parentKey: 'Queens_Pawn_Game', group: 'Openings', puzzles: 200,
  },
]

test('My Openings starts empty, keeps what the owner adds, and opens its puzzles', async ({ page }) => {
  type Card = { key: string; side: string | null; variations: { key: string }[] }
  let cards: Card[] = []
  const answer = () => ({
    cards: cards.map((card) => ({
      ...card, side: card.side ?? 'white', line: ['d2d4', 'd7d5', 'c1f4'],
      variations: card.variations.map((entry) => ({ ...entry, line: ['d2d4', 'd7d5', 'c1f4'] })),
    })),
  })
  await stubApi(page, 'disconnected')
  await page.route('**/api/training/puzzles/categories', (route) => route.fulfill({ json: { categories: CATEGORIES } }))
  await page.route('**/api/openings/cards', (route) => {
    if (route.request().method() === 'PUT') cards = (route.request().postDataJSON() as { cards: Card[] }).cards
    return route.fulfill({ json: answer() })
  })

  await page.route('**/api/study/sources', (route) => route.fulfill({ json: { limit: 40, studies: [{
    id: 'AbCd1234', name: 'London basics', author: 'Author', chapters: 3, sideLines: 0, sideLinesLeftOut: 0,
    url: 'https://lichess.org/study/AbCd1234', fetchedAt: '2026-12-27T10:00:00Z',
  }] } }))
  await page.route('**/api/repertoires', (route) => route.fulfill({ json: { limit: 50, repertoires: [{
    id: 3, name: 'London System', subname: 'for blitz', note: '', color: 'white', startMoves: [], moveCount: 1,
    coverageTarget: 1000, updatedAt: '2026-12-27T10:00:00Z',
  }] } }))

  // The address My Openings had in Puzzles leads to it.
  await page.goto('/#/puzzles/openings/mine')
  await expect(page).toHaveURL(/#\/openings\/mine$/)
  await expect(page.getByRole('heading', { level: 1, name: 'My Openings' })).toBeVisible()
  await expect(page.getByText(/No openings yet/)).toBeVisible()
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0)

  const search = page.getByRole('searchbox', { name: 'Find an opening' })
  await search.fill('london')
  await page.getByRole('button', { name: 'Add London System', exact: true }).click()
  await search.fill('caro')
  await page.getByRole('button', { name: 'Add Caro-Kann Defense' }).click()
  await search.fill('')
  await page.reload()
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['London System', 'Caro-Kann Defense'])

  // The card holds only the name, which opens the opening's page.
  await page.getByRole('link', { name: 'London System' }).click()
  await expect(page).toHaveURL(/#\/openings\/mine\/London_System$/)
  await expect(page.getByRole('heading', { level: 2, name: 'London System' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'White' })).toBeChecked()
  await page.getByRole('radio', { name: 'Black' }).check()
  await page.getByRole('button', { name: 'Add a variation' }).click()
  await page.getByRole('searchbox', { name: 'Find a variation' }).fill('london')
  await page.getByRole('button', { name: "Add Queen's Pawn Game London System" }).click()
  await page.getByRole('button', { name: 'Done adding variations' }).click()
  await page.getByRole('button', { name: 'Connect one of your studies' }).click()
  await page.getByRole('button', { name: 'Connect London basics to London System' }).click()
  await page.getByRole('button', { name: 'Connect one of your repertoires' }).click()
  await page.getByRole('button', { name: 'Connect London System (for blitz) to London System' }).click()

  await page.reload()
  await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked()
  await expect(page.getByRole('link', { name: "Queen's Pawn Game London System" })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Connected studies' }).getByRole('link', { name: 'London basics' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Connected repertoires' }).getByRole('link', { name: 'London System (for blitz)' })).toBeVisible()
  // No sideways scrolling at any width.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`opening-${width}.png`), fullPage: true })
  }

  await page.getByRole('link', { name: 'Puzzles: London System' }).click()
  await expect(page).toHaveURL(/#\/puzzles\/category\/opening-family\/London_System$/)
})
