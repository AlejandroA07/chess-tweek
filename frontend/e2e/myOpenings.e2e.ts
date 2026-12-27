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
  type Card = { key: string; variations: { key: string }[] }
  let cards: Card[] = []
  const answer = () => ({
    cards: cards.map((card) => ({
      ...card, line: ['d2d4', 'd7d5', 'c1f4'],
      variations: card.variations.map((entry) => ({ ...entry, line: ['d2d4', 'd7d5', 'c1f4'] })),
    })),
  })
  await stubApi(page, 'disconnected')
  await page.route('**/api/training/puzzles/categories', (route) => route.fulfill({ json: { categories: CATEGORIES } }))
  await page.route('**/api/openings/cards', (route) => {
    if (route.request().method() === 'PUT') cards = (route.request().postDataJSON() as { cards: Card[] }).cards
    return route.fulfill({ json: answer() })
  })

  // The address My Openings had in Puzzles leads to it.
  await page.goto('/#/puzzles/openings/mine')
  await expect(page).toHaveURL(/#\/openings\/mine$/)
  await expect(page.getByRole('heading', { level: 1, name: 'My Openings' })).toBeVisible()
  await expect(page.getByText(/No openings yet/)).toBeVisible()
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0)

  const search = page.getByRole('searchbox', { name: 'Find an opening' })
  await search.fill('london')
  await page.getByRole('button', { name: 'Add London System', exact: true }).click()
  await page.getByRole('button', { name: 'Add a variation to London System' }).click()
  await page.getByRole('searchbox', { name: 'Find a variation for London System' }).fill('london')
  await page.getByRole('list', { name: 'Find a variation for London System: results' })
    .getByRole('button', { name: "Add Queen's Pawn Game London System" }).click()
  await search.fill('caro')
  await page.getByRole('button', { name: 'Add Caro-Kann Defense' }).click()
  await search.fill('')
  await page.getByRole('button', { name: 'Done adding variations to London System' }).click()

  await page.reload()
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['London System', 'Caro-Kann Defense'])
  await expect(page.getByRole('link', { name: "Queen's Pawn Game London System", exact: true })).toBeVisible()
  // No sideways scrolling at any width.
  for (const width of [1280, 560]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }

  await expect(page.getByRole('link', { name: 'New repertoire from London System' }))
    .toHaveAttribute('href', '#/openings/repertoires/new/line/d2d4,d7d5,c1f4')
  await page.getByRole('link', { name: 'Puzzles: London System' }).click()
  await expect(page).toHaveURL(/#\/puzzles\/category\/opening-family\/London_System$/)
})
