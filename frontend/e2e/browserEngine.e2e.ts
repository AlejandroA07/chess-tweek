import { expect, test } from '@playwright/test'
import { stubApi } from './api'

// The real engine file in a real browser: only the server's side of the talk is scripted.
test('the page runs the built-in Stockfish when the app asks for it', async ({ page }) => {
  await stubApi(page, 'disconnected')
  const commands = ['uci', 'isready', 'position fen 6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'go nodes 20000']
  const printed: string[] = []
  let given = false
  await page.route('**/api/engine/browser/commands', async (route) => {
    if (given) await new Promise((resolve) => setTimeout(resolve, 200))
    await route.fulfill({ json: { task: 'task-1', commands: given ? [] : commands, replaced: false } })
    given = true
  })
  await page.route('**/api/engine/browser/output', async (route) => {
    printed.push(...(route.request().postDataJSON() as { lines: string[] }).lines)
    await route.fulfill({ status: 204 })
  })
  await page.goto('/')

  await expect.poll(() => printed.at(-1), { timeout: 20_000 }).toMatch(/^bestmove a1a8/)
  expect(printed).toContain('id name Stockfish 19 Lite WASM')
  expect(printed).toContain('readyok')
})
