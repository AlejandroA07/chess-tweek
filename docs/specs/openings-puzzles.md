# Openings Puzzles: replacing Puzzle Loop

Status: removed on 2026-12-27 by the owner, with its pages, API, index and progress (migration V70). The attempts stay in the Training Lists. Its old addresses open the Training Dashboard. An opening's page in My Openings leads to its puzzles in Puzzles and, over the board, to Study this variation (`my-openings.md`); Woodpecker's Opening set uses the same openings. The rest of this document describes the feature as it was. The next section replaced what the later ones say about two fixed openings.

## The owner's openings (owner decision, 2026-12-27)

- **The openings** are those on My Openings (`my-openings.md`), in the same order. Nothing is built in. Without cards the page leads to My Openings.
- **Each opening** has a card for the whole opening, as Lichess files it, then one for every variation saved on it.
- **The side** is the one on the opening's card. Each side keeps its own progress.
- **The index** holds every opening and variation of the library for both sides (migration V69), so an added opening has its puzzles at once.
- **Addresses:** `#/training/openings-puzzles/{opening}/{variation}` and `/{phase}` below it, and the same parts in the API. The whole opening has its own key in both places. Only what is on the owner's cards is answered.
- The packages, their order, the progress and Restart are unchanged. Progress made before stays with its variation, and shows once the variation is on a card.

## What the owner asked for

- Rename **Puzzle Loop** to **Openings Puzzles**.
- Use only Lichess library Puzzles that come from the owner's openings: the **London System** (as White) and the **Caro-Kann Defense** (as Black). No own mistakes, no ordinary moves, no other openings.
- Split the Puzzles by **variation**. Each variation has **two packages**: **Opening** and **Middlegame** (decision 10).
- Rate the Puzzles **1600–1999** for now. The range must be easy to change later. Since 2026-12-25 (#238) this is the range of a whole library; when the owner keeps a rating range, the packages use it. Since 2026-12-26 no range is fixed: a whole library uses every rating (`docs/specs/puzzle-library-filter.md`, decision 9).
- Track each package's progress as a **percentage done**.
- Navigation: Openings Puzzles page → both openings with their variations → a variation's two packages → a package's board.
- While solving, show the Puzzle board, with a **second board on the right** showing the variation's **starting position** (the position that gives the variation its name), not the Puzzle.

## What already exists and is reused

| Existing piece | Where | Reuse |
|---|---|---|
| Lichess opening tags on every Puzzle (`OpeningTags`, a family and a variation) | `training_puzzle_current.source_opening_tags`, categories of kind `opening_family` / `opening_variation` | The variation split |
| Phase themes `opening`, `middlegame` | Theme categories in `training_puzzle_category` | The two packages |
| Variation puzzle packages (Opening and Middlegame only, 1800–2199, quality gates, hardest first, place per account, Mastered skipped) | `puzzles/api/VariationPuzzles.java`, migrations V24/V25, `PuzzleCategoryIndex`, `frontend/src/features/puzzles/VariationPuzzles.tsx` | The model to copy for the index, the place, and the package cards |
| Name to tag conversion | `VariationPuzzles.tagKey` | Matching the opening table's names to Lichess tags |
| Bundled offline Lichess opening table (CC0) | Used by Game Review and Study this variation | Each variation's name and starting position |
| Shared Puzzle player and attempt engine (Wrong Moves, hints, Solve Time, Training Lists) | `frontend/src/features/puzzles/PuzzlePlayer.tsx`, `PuzzleTraining` | Solving |
| Board component | `frontend/src/shared/chess/ChessBoard.tsx` | The second, read-only board |
| Dashboard cards | `frontend/src/shared/ui/DashboardCards.tsx` | The opening, variation, and package lists |

The Study this variation packages stay as they are and are never mixed with Openings Puzzles (owner decision 4).

## Facts from the owner's library (2026-11-01 snapshot)

Lichess tags these variations. The counts are the existing Opening / Middlegame packages at **1800–2199** with the quality gates, capped at 1,000. They show which variations are large enough to use. The 1600–1999 counts must be measured in Part 1.

**London System.** Lichess files it under several families, depending on Black's reply and the move order:

| Lichess tag | Opening | Middlegame |
|---|---|---|
| `Queens_Pawn_Game_London_System` (1.d4 d5 2.Bf4) | 101 | 515 |
| `Queens_Pawn_Game_Accelerated_London_System` | 270 | 1,000 |
| `Indian_Defense_London_System` (1.d4 Nf6 2.Bf4) | 34 | 177 |
| `Indian_Defense_Accelerated_London_System` | 8 | 44 |
| `London_System` family (incl. `Other_variations`, `Poisoned_Pawn_Variation`) | 34 | 198 |

**Caro-Kann Defense.** The large variations:

| Lichess tag | Opening | Middlegame |
|---|---|---|
| `Advance_Variation` | 243 | 1,000 |
| `Exchange_Variation` | 115 | 602 |
| `Classical_Variation` | 72 | 384 |
| `Other_variations` | 365 | 1,000 |
| `Hillbilly_Attack` | 60 | 187 |
| `Maroczy_Variation` | 51 | 167 |
| `Accelerated_Panov_Attack` | 82 | 173 |
| `Main_Line` | 38 | 115 |
| `Karpov_Variation` | 44 | 107 |

About 40 more Caro-Kann tags have fewer than 30 Puzzles each, often 0–5.

Notes:
- A Puzzle tagged `endgame` still carries the opening tags of the game it came from, but at 1600–1999 there are only 0–5 per variation, so Endgame is dropped (decision 10).
- Only Puzzles where the owner's side is to move are kept (owner decision 2): White for the London, Black for the Caro-Kann. The Lichess Puzzle FEN is the position before the opponent's setup move, so the solver's side is the opposite of the FEN's side to move.

## Proposed design

### Catalogue (fixed, owner-editable)

A small allowlist in code (`OpeningsPuzzleCatalog`), not a database table:

- **London System (White):** the five London tags above, grouped and shown under friendlier names ("London vs ...d5", "London vs ...Nf6", "Accelerated London vs ...d5", "Accelerated London vs ...Nf6", "London System, other").
- **Caro-Kann Defense (Black):** every Caro-Kann variation tag with at least one Puzzle at 1600–1999, largest first, however small (decision 9). Lichess's `Other_variations` is the "Other Caro-Kann lines" card, listed last.
- Each entry names its starting line (UCI moves) so the starting position comes from the bundled opening table: the shortest line whose name gives the entry's tag through `tagKey`. "Other" entries use the family's base position (1.d4 Bf4 / 1.e4 c6).

### Packages

- Two per variation: `opening`, `middlegame` (Lichess phase themes).
- Rating: the library's range (`docs/specs/puzzle-library-filter.md`, decision 9). Changing it rebuilds the index on the next start.
- Only Puzzles where the owner's side is to move.
- The library's quality limits, no others.
- Order: **easiest first**, then Puzzle ID.
- Cap: none at first. The packages are small enough to finish.
- A Puzzle with several matching tags counts in each matching variation.

### Progress

- Per account and package, store each Puzzle the owner **finished** (first attempt result kept: solved clean, solved with help, or failed). The attempt itself is an ordinary Puzzle attempt and updates the Puzzle Training Lists (owner decision 7).
- **Percentage done** = finished Puzzles / package size, rounded down. The variation card shows the average of its non-empty packages, and each opening shows the total over its variations.
- Each package card also shows **solved clean %** (first try, no hint, no wrong move), so "done" and "done well" are both visible.
- Next Puzzle: the first unfinished one in package order. **Restart** clears the package's progress after a confirmation. Attempts still update the shared Training Lists as every other Puzzle does.
- Mastered Puzzles are **not** skipped, unlike Study this variation, so 100% means every Puzzle of the package was played.

### Storage (one migration)

- `training_openings_puzzle_member (variation_key, phase, sort_rating, puzzle_id)`: derived index, rebuilt after every Puzzle import and when the range or catalogue changes (a rules version, like the Puzzle Loop collection). A startup rebuild of a downloaded library runs in the background while the pages say the puzzles are being prepared (`platform-upgrade.md`, Phase 4, Startup).
- `training_openings_puzzle_count (variation_key, phase, puzzle_count)`.
- `training_openings_puzzle_progress (account_id, variation_key, phase, puzzle_id, first_result, finished_at_ms)`. As built in Part 1, this is `training_openings_puzzle_attempt` (migration V40), linking each attempt started from a package; the first result is read from the earliest completed linked attempt.
- Selection joins `training_puzzle_current`, so a Puzzle removed by a later import is never served.
- Puzzle Loop tables (V28, V29): dropped in Part 3 (owner decision 8).

### API (`/api/training/openings-puzzles`, connected account, same-origin writes)

| Method and path | Purpose |
|---|---|
| `GET /` | Both openings, their variations, each package's size, percentage done, and solved-clean percentage, plus the range in use |
| `GET /variations/{key}` | One variation: name, side, starting line and FEN, the two packages |
| `POST /variations/{key}/{phase}/attempts` | Start the next unfinished Puzzle (attempt without solution); `409 ladder_complete` when the package is finished |
| `POST /variations/{key}/{phase}/restart` | Clear the package progress; `204` |

`key` comes from the catalogue allowlist, and `phase` from `opening|middlegame`. Both are validated before the session check, and all SQL is parameterized.

### Interface

Routes, replacing `#/training/thinking/loop` (the old route redirects to the new one):

1. `#/training/openings-puzzles`: page title **Openings Puzzles**, then two sections, **London System (White)** and **Caro-Kann Defense (Black)**, each a `DashboardCards` grid with one card per variation showing its name and percentage done.
2. `#/training/openings-puzzles/{variation}`: the variation's name, its starting position on a small board, and two package cards (Opening and Middlegame), each with size, percentage done, solved-clean percentage, Start or Continue, and Restart with an inline confirmation. An empty package says so and offers no Start.
3. `#/training/openings-puzzles/{variation}/{phase}`: the shared `PuzzlePlayer` on the left. On the right, a read-only `ChessBoard` titled "Variation starting position", oriented to the owner's side (White for London, Black for Caro-Kann), with the variation's moves listed underneath. On narrow windows the reference board moves below the Puzzle board. After each Puzzle: **Next puzzle** and **Back to the variation**, and the percentage updates.

Renames: the Training sub-menu item, the Training Dashboard card and its status line (`trainingDashboardStatus.ts`), `MainDashboard`, and the `AGENTS.md` architecture paragraph. The layout has two boards.

### What is removed

- The Read / Choose / Test / Verify routine in this mode (owner decision 1).
- Own-mistake and ordinary-move positions in this mode. They stay available in Guided Reasoning and Practice positions. `LoopPositionCollection` is no longer needed once nothing reads its positions.

## Delivery parts

Each part is its own `feature/<topic>` branch passing `node scripts/verify.mjs`.

1. **Part 1, index and progress (backend):** catalogue, migration, index rebuild, progress, API, tests (`OpeningsPuzzlesTest` on a real database with re-tagged built-in Puzzles: tags, phases, range and gates, order, percentage, restart, refusals; controller tests for validation, same-origin, and disconnected). Measure the 1600–1999 package sizes on a copy of the owner's library and record them, then confirm the Caro-Kann list with the owner.
2. **Part 2, the pages:** the three routes, the reference board, the renames, the old-route redirect, the layout, and frontend tests (`OpeningsPuzzles.test.tsx`: lists with percentages, the variation page, playing a package to its end, reference board orientation, empty package, failed load with retry, disconnected).
3. **Part 3, retire Puzzle Loop:** remove the API and collection listener (the old frontend page was already removed in Part 2, once the redirect made it unreachable), drop the V28/V29 tables with a new migration. Tracked in issue #158.

## Owner decisions (2026-12-10)

1. **No thinking routine.** Openings Puzzles are solved as normal Puzzles with the shared Puzzle player. No Read / Choose / Test / Verify questions.
2. **Owner's side only.** A package holds only Puzzles where the side playing the opening is to move: White in the London System, Black in the Caro-Kann Defense.
3. **Easiest first**, then Puzzle ID.
4. **Study this variation packages stay separate and unchanged** (Opening and Middlegame, in the library's range, on the Study this variation page under Openings). Openings Puzzles has its own index, and the two never share packages or progress.
5. **Five separate London cards.** Each of the five Lichess London names is its own variation, with its own packages and starting position: "Queen's Pawn Game: London System", "Queen's Pawn Game: Accelerated London System", "Indian Defense: London System", "Indian Defense: Accelerated London System", and "London System" (which also holds `Other_variations` and `Poisoned_Pawn_Variation`).
6. **One "Other Caro-Kann lines" card.** Lichess's `Other_variations` is one card. (The 30-Puzzle grouping first decided here was replaced by decision 9.)
7. **Same rules as every Puzzle.** Each attempt is an ordinary Puzzle attempt: Wrong Moves, hints, Show solution, and Solve Time update the Puzzle Training Lists, and the Puzzle shows up there as any other does. A Puzzle counts as **done** for the percentage once its attempt is finished, whatever the result.
8. **Delete the old Puzzle Loop data** in Part 3, with a migration that drops the V28 and V29 tables.
9. **Every Caro-Kann variation is its own card (2026-12-10, after the Part 1 measurement).** No threshold and no grouping: every Caro-Kann variation with Puzzles that meet the conditions has a card, however few it has, and every Puzzle that meets the conditions is in its package. Only Lichess's `Other_variations` is "Other Caro-Kann lines", which the owner confirmed.
10. **No Endgame packages (2026-12-10).** Each variation has only the Opening and Middlegame packages.
