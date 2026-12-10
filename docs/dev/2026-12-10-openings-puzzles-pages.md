# Openings Puzzles: the pages (Part 2)

Scope and owner decisions: `docs/planning/14-openings-puzzles.md`. Part 1 (the index, the progress, and the API) is in `2026-12-10-openings-puzzles-index.md`. Visual rules: `docs/app-material/DESIGN.md`, "Thinking Practice", Openings Puzzles. This part is frontend only. It also removes Puzzle Loop's frontend page, which the redirect made unreachable; Part 3 retires Puzzle Loop's backend API, collection, and data.

## Routes

| Address | Page |
|---|---|
| `#/training/openings-puzzles` | The Openings Puzzles page: both openings with a card per variation |
| `#/training/openings-puzzles/{variation}` | One variation: its starting position and its two packages |
| `#/training/openings-puzzles/{variation}/{opening\|middlegame}` | One package in the shared puzzle player |
| `#/training/thinking/loop` | Puzzle Loop's old address; replaced at once by `#/training/openings-puzzles` |

The variation is the Lichess opening tag the API uses. The address is checked against the same `[A-Za-z0-9_-]{1,120}` pattern before any request; a malformed address is not an Openings Puzzles route. Every page needs the Lichess connection. While disconnected the page asks for it and makes no request, and a lost session is reported as on every other Training page.

## What each page shows

- **Openings Puzzles** (titled "Openings Puzzles", centred like a dashboard): "Back to Training dashboard", then "London System (White)" and "Caro-Kann Defense (Black)". Each opening shows its percentage done, and the shared `DashboardCards` show one card per variation in the API's order (London in the owner's order, Caro-Kann largest first with Other last). Each card has the package sizes and its own percentage done.
- **A variation:**
  - its name, its line ("1. e4 c6 2. d4 d5 3. e5"), and its percentage done;
  - the starting position on a small read-only board from the owner's side, with the line's last move marked;
  - two package cards, each with the rating range, size, done and solved-clean percentages, Start or Continue, and Restart with an inline confirmation.

  An empty package says so and offers no Start. A finished package says every puzzle is done and offers only Restart.
- **A package:**
  - **The player:** the shared `PuzzlePlayer` with its header and "Back to the variation". Beside the board, the package fact reads "Puzzle 12 of 125 · 9% done".
  - **The starting position:** the player's `aside` slot holds the "Variation starting position" panel, a read-only `ChessBoard` from the owner's side with the line under it. On narrow windows it stacks under the puzzle panel.
  - **After a puzzle:** the package's percentage is read again and shown at once ("Opening puzzles: 10% done (13 of 125)"), with "Next puzzle", "Back to the variation", and the source game link.
  - **At the end:** when every puzzle is done (`409 ladder_complete`), the player says so and offers "Back to the variation".

## Renames

Puzzle Loop is replaced by Openings Puzzles in:
- the Training sub-menu;
- the Training Dashboard card, whose status line shows each opening's percentage done ("London System 12% · Caro-Kann Defense 3% done");
- the main Dashboard's Training card description;
- the page titles, `DESIGN.md`, and the `AGENTS.md` architecture paragraph.

**Puzzle Loop's frontend removed.** With its address redirecting, the Puzzle Loop page could no longer be opened, and its tests exercised it through that retired address. So this part removes the page and its pieces:
- `PuzzleLoop.tsx` and `PuzzleLoop.test.tsx`;
- its API client, `puzzleLoopApi.ts`;
- `RoutineForm.tsx`, which only Puzzle Loop used.

The Thinking Practice catalog client stays, because Guided Game uses it. Part 3 now only removes the backend.

## Review fixes (before the pull request)

- **Percentage after each puzzle:** the Spec review found that the percentage only moved when the next puzzle loaded. It is now read again on the completion screen.
- **Failed loads:** the variation and package pages keep their back link while loading and after a failed load, and both failed loads with "Try again" are tested.
- **Focus after Restart:** focus no longer drops to the page. It waits on the package's heading until Start comes back.
- **Shared code and helpers:**
  - one hook loads a variation for both pages;
  - the line text has one helper;
  - the client reuses the shared whole-number check and the board's side type;
  - the route pattern is built from the page's address;
  - Puzzle Loop's old address is read in one place, `trainingRedirect`.
- **The redirect:** it runs in an effect instead of inside a route getter.
- **Not shared:** the package card stays separate from the Study this variation one, whose progress is a place in the package rather than done and solved-clean percentages.

## Verification

- `OpeningsPuzzles.test.tsx`:
  - both openings with their variation cards and percentages, and the percentage read again after a puzzle;
  - failed loads with Try again on all three pages;
  - the variation page with its starting board drawn from Black's side and the last move marked;
  - both package cards, and Restart with its confirmation and focus;
  - an empty and a finished package;
  - playing a package to its end, with the reference board oriented to the owner's side;
  - the disconnected state and a lost session.
- `ThinkingPractice.test.tsx`: the new routes, the old address, and the dashboard card and its status line.
- `App.test.tsx`: the sub-menu, the page titles and current-page marks, and the redirect from Puzzle Loop's old address.
- `node scripts/verify.mjs` passes: 32 frontend test files with 346 tests, and 732 backend tests.
