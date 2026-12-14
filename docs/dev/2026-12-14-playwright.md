# Browser tests with Playwright Test

Platform upgrade plan Part 1.3, fourth step (`docs/planning/16-platform-upgrade-plan.md`), 2026-12-14. Playwright Test 1.66.0 is a development-only dependency, approved on 2026-12-13.

## What they test

The unit tests (Vitest with jsdom) check each screen in a simulated page. The browser tests open the real production build in Chromium and walk through the app the way the owner does:

| Test (`frontend/e2e/shell.e2e.ts`) | What it proves |
|---|---|
| A first start without Lichess asks to connect | The app opens with no account and offers Connect Lichess. |
| The connected owner reaches every destination from the header | Training, Games, Puzzles, Openings, Admin, and Dashboard each open with their own title and their own content (card links, or Admin's Stockfish panel), and no "Opening the page…" is left. |
| A retired Training address opens its replacement | The old Puzzle Loop address opens Openings Puzzles. |
| The Dashboard loads without the code of the other pages | The first load does not fetch the Puzzles code, and opening Puzzles does (`docs/dev/2026-12-14-code-splitting.md`). Checked by breaking it on purpose: with Puzzles imported eagerly, this test fails. |

## How they run

- `frontend/playwright.config.ts` serves the built interface with `vite preview` on `127.0.0.1:4173`.
- `frontend/e2e/api.ts` answers every `/api` request inside the browser: the session as each test needs it, and a plain server error for everything else, so pages show their own error states. No backend, Lichess account, or network is used, so the tests run the same on Mac and Windows.
- Files are named `*.e2e.ts`, so Vitest does not run them, and `frontend/tsconfig.e2e.json` type-checks them with the browser's types. `@types/node` is not needed: the config uses no Node APIs. It forbids `test.only` everywhere, never reuses a server already on the port, blocks service workers, and `vite preview` forwards no `/api` requests (`preview.proxy` is empty), so no request can reach a real backend.
- The tests run in parallel; the four take about 4 seconds.

## Commands and the gate

- `pnpm frontend:e2e` runs them. It needs a build first (`pnpm frontend:build`).
- `node scripts/verify.mjs` runs them after the production build. Just before, it runs `playwright install chromium`, which downloads the browser once (about 100 MB, into the user's Playwright cache) and does nothing later.
- Both CI jobs run them. The macOS job runs them through the gate; the Windows job has its own install and test steps.

## Playwright MCP and Playwright Test

The Playwright MCP is how an agent explores the running app by hand. Playwright Test repeats a check on every change at no cost. An agent explores with the MCP once, then writes the check as a test here.

## Next

The journeys against the real backend (first start, Puzzle download and solving, game import, game analysis, and repertoire training) come with Part 3.5, when Windows runs the backend too.
