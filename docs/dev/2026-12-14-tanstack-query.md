# TanStack Query, and ESLint joins the gate

Platform upgrade plan Part 1.3, second step (`docs/planning/16-platform-upgrade-plan.md`), 2026-12-14. It follows `docs/dev/2026-12-13-eslint.md`, which left 26 `set-state-in-effect` findings in data-loading effects for this step.

## What changed

- **TanStack Query 5.108.7** (`@tanstack/react-query`, approved 2026-12-13) holds the server reads. `App` creates one client (`src/queryClient.ts`) and provides it to the whole app.
- **The client keeps the old behaviour on purpose:** no automatic retries (a lost session or a refused request still shows at once, with its own Try again), and no refetching when the window regains focus or the network returns. Turning these on is a later, measured change.
- **ESLint is in the gate.** `scripts/verify.mjs` runs `pnpm frontend:lint` after the frontend tests, and the Windows CI job runs it too. `pnpm frontend:lint` reports zero findings, and any new warning now fails the gate.

## How a page reads data now

Three small helpers keep every page's screens exactly as they were:

- `useReadFailure(error, classify, onSessionFailure, ignoreFailure)` (`src/useReadFailure.ts`). The pages' failure helpers both classify an error and report a lost session to the shell. This runs the helper once during render with reporting switched off, to learn what to show, and once per failure in an effect, to report it. Rendering stays pure and each failure is reported once.
- `queryView` and `failureView` (`src/queryView.ts`) turn a query into the page's own loading, ready, and failed states. Data stays on screen while it is read again. A failed read shows its failure unless it is a lost session, which the shell takes over. Try again shows loading. Only the Puzzle corpus progress poll keeps its last data on a failed read (`keepDataOnError`), as it did before.
- `src/queryKeys.ts` names the keys that several pages share (Training List counts, ladders, Own Puzzles overview, Puzzle categories, Thinking Guide counts), so they share one cached answer.

An action that changes what a read shows (Check again, Start import, saving the Chess.com username, deleting a playthrough or a kept line, a lost session) stores its result with `storeResult` (`src/queryClient.ts`). That first cancels any read of the same key still under way, so an older answer cannot overwrite the new one. A failure is reported to the shell only once its read has finished, so a page opened again does not report its old cached failure a second time.

Effects that only reset state when what they show changed were replaced in two ways. Some now use React's "adjust state during render" pattern: the Game Review's first position, the note editor when the position changes, and the Own Puzzles page that a change emptied. Others store what the owner picked together with the item it belongs to: the study and repertoire cursors, and the Guided Game step.

## Converted

The Admin panels (engine, Chess.com username, Puzzle corpus with its progress poll, game retrieval), Game Review, Guided Game's chosen game and saved games, the study page (variation and engine line), studies at a position, the Explorer statistics and notes, repertoire lines and coverage statistics, Openings Puzzles, variation packages, Training List pages (`useLoaded`), the Puzzles dashboard, Puzzle categories, the paged Own Puzzles lists, saved playthroughs, the Thinking Guide's counts and kept lines, and the Lichess session.

Behaviour the owner may notice:

- **Shared reads.** The Chess.com username is read once for both Admin panels, and saving it updates both. A page opened again shows its last data at once and refreshes it in the background.
- **Related reads refresh together.** Saving a note refreshes the note at every position read so far (My Openings still loads its own list each time it opens). Restarting an Openings Puzzles package refreshes the overview's percentages. Removing a kept Thinking Guide line refreshes the Training counts.
- **Logging out clears cached reads.** Logging out removes every cached read except the session, so nothing read for the account stays in memory.

## Not converted yet

- **Games lists (`GamesLibrary.tsx`).** The list pages through the catalog 50 games at a time. It removes duplicates when a page is added, moves the next page back by one when a game is unstarred on Favorite Games, and refreshes loaded pages in place after an analysis. Moving it to `useInfiniteQuery` means rebuilding all three. Here it was fixed the other way React recommends instead: the stored list remembers the request it was loaded for, and a list loaded for another request shows as loading. `App` now keys the library by account as well as list, so a new account starts a fresh library and the old selection-reset effect is gone. Moving it to `useInfiniteQuery` fits best with splitting that file (Part 5.2).
- **Other hand-written reads.** About a dozen reads and request flows still use their own effects: the dashboards' summaries, the repertoire load and trainer, the Explorer line, Guided Game's start games, and the automatic analysis poll. They pass every lint rule. They move to TanStack Query with their pages, during the React Router step and Part 5.2.

## Tests

- `src/test/render.tsx` wraps every test render in a fresh query client, so no test sees another's server data. The 28 test files that render import `render` from there instead of `@testing-library/react`.
- One test changed: "opens from Games with Open Game…" in `GameReview.test.tsx` now waits for the review's opening line (`findByText`) before checking the rest, because query results reach React in a separate task. No assertion was removed or weakened.
- `src/useReadFailure.test.ts` (4 tests) covers reporting a failure once, and not reporting a cached failure while its page reads again.
- All 379 frontend tests and 760 backend tests pass.
