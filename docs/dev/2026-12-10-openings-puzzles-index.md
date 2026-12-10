# Openings Puzzles: index, progress, and API (Part 1)

Scope and owner decisions: `docs/planning/14-openings-puzzles.md`. This part is backend only. It has no page yet; Part 2 adds the pages and renames Puzzle Loop, and Part 3 retires Puzzle Loop.

## What is indexed

A package is one variation and one phase (`opening`, `middlegame`, `endgame`, the Lichess phase Themes). A Puzzle joins a package when it meets every one of these:

- **Current:** it is in the current library (`training_puzzle_current`).
- **Rating:** 1600 to 1999 (`OpeningsPuzzles.LOW_RATING` and the exclusive `HIGH_RATING`).
- **Quality gates:** the guided-course gates, as in the variation packages: rating deviation at most 90, popularity at least 80, at least 200 plays.
- **Owner's side to move (owner decision 2):** White for a London tag, Black for a Caro-Kann tag. The stored `position_fen` is the position after the setup move, so its side to move is the solver's side.
- **Opening tag:** one of the variation's Lichess opening tags.

The cards come from these tags:

- **London System (five cards, owner decision 5):** `Queens_Pawn_Game_London_System`, `Queens_Pawn_Game_Accelerated_London_System`, `Indian_Defense_London_System`, `Indian_Defense_Accelerated_London_System`, and the family tag `London_System`, which holds the family's `Other_variations` and `Poisoned_Pawn_Variation`. They are listed in that order under the owner's names.
- **Caro-Kann Defense (owner decision 6):** every `Caro-Kann_Defense_…` variation tag with at least 30 Puzzles across its three packages gets its own card, largest first. Smaller variations and `Caro-Kann_Defense_Other_variations` are joined into one card, **Other Caro-Kann lines** (key `Caro-Kann_Defense_Other_lines`, never a Lichess tag), which is always listed last.

A Puzzle with several matching tags counts in each matching variation. Packages run easiest first, then by Puzzle ID (owner decision 3), with no cap.

## Names and starting positions

A variation's name and starting line come from the bundled Lichess opening table, offline. `OpeningTable` now keeps each named line's moves in UCI (`OpeningTable.lines()`). The service picks:

1. the shortest line whose whole name gives the variation's tag through `VariationPuzzles.tagKey`;
2. if there is none, the shortest line whose name before a comma does;
3. for Other Caro-Kann lines, or a Caro-Kann tag with no line, the family's line, 1.e4 c6.

The London cards use the owner's names. The plan's sketch said "1.d4 Nf6 2.Bf4" for Indian Defense: London System. That line is the Accelerated one. The table names Indian Defense: London System at 1.d4 Nf6 2.Nf3 e6 3.Bf4, and that position is used.

## Index rebuilds

The index lives in `training_openings_puzzle_member` and `training_openings_puzzle_count` (migration V39). It is derived data, rebuilt in two cases:

- after every Puzzle import, from `PuzzleCategoryIndex.refreshCounts()`, with the ladders and the variation packages;
- at startup, by `OpeningsPuzzleIndexRefresh`, when `training_openings_puzzle_index_state` was built with different rules. The rules are the rules version, the rating range, and the own-card threshold. With no change, a start costs one query. A failed build is logged and never stops the application starting.

So changing `LOW_RATING`, `HIGH_RATING`, `MIN_OWN_CARD`, or `INDEX_RULES_VERSION` rebuilds the index on the next start. The migration itself only creates the tables. The first start after it builds the index, which took about 6 seconds on the owner's library (measured read-only, below).

## Progress

- **Start:** a package's next Puzzle is its first one, in package order, that the account has not done and that is still current. It is started as an ordinary category attempt of the shared Puzzle training (owner decision 7). Wrong Moves, hints, Show solution, and Solve Time therefore update the Puzzle Training Lists, and a Mastered Puzzle is not skipped.
- **What is stored:** `training_openings_puzzle_progress` keeps one row per account, package, and Puzzle, with the latest attempt started from the package.
- **When a Puzzle counts as done:** once that attempt is completed in the shared player, the next read of Openings Puzzles keeps its result in `first_result`. The result never changes again until a restart. The values are:
  - `clean`: no wrong move, no hint, no Show solution;
  - `helped`: solved after a hint or a wrong move;
  - `failed`: finished with Show solution.

  An abandoned or unfinished attempt is not done, so the same Puzzle comes again.
- **Why results are kept on the next read:** the attempt is finished through the existing Puzzle endpoints, so Openings Puzzles does not reach into the Puzzle attempt flow. The package's overview, variation, and next calls all settle finished attempts first.
- **Percentages:**
  - **Package:** done Puzzles over the package size, rounded down. Solved clean uses the package size too, so "done" and "done well" read on the same scale.
  - **Variation:** the average of its non-empty packages. An empty Endgame package would otherwise keep a variation below 100% for good.
  - **Opening:** done Puzzles over all its packages.

  Only Puzzles still in the package count.
- **Restart** clears one package's rows for the account. It never touches the Training Lists.

This differs from the plan's storage sketch in one way: the progress row also holds `attempt_id` and `started_at_ms`. That is how a finished attempt is matched to its package. `first_result` and `finished_at_ms` stay empty until then.

## API

All under `/api/training/openings-puzzles`, for the connected account. Writes are same-origin POSTs. The variation key (`[A-Za-z0-9_-]{1,120}`) and the phase (`opening|middlegame|endgame`) are validated before the session is checked. The catalogue decides whether a valid key is a card. All SQL is parameterized.

| Method and path | Answer |
|---|---|
| `GET /api/training/openings-puzzles` | `low`, `high`, and both openings (`key`, `name`, `side`, `percentDone`), each with its variations (`key`, `name`, `puzzles`, `percentDone`) and three packages (`phase`, `puzzles`, `done`, `solvedClean`, `percentDone`, `percentSolvedClean`) |
| `GET …/variations/{key}` | `opening`, `low`, `high`, `variation`, `startingLine` (UCI and SAN), and `startingFen`; `404 pattern_not_found` when the key is not a card |
| `POST …/variations/{key}/{phase}/attempts` | `201` with `attempt` (no solution), `position` in the package, and the package's `progress`; `409 ladder_complete` when every Puzzle is done; `404 pattern_not_found` when the key is not a card |
| `POST …/variations/{key}/{phase}/restart` | `204`, or `404 pattern_not_found` |

The error codes are the existing ones, so the shared player handles a finished package as it handles a finished ladder.

## Measured package sizes (owner's library, 2026-12-10)

The sizes were measured on the owner's library (`var/chess-tweek.db`, 2026-11-01 snapshot) with the index query run as a read-only `SELECT` on the database opened immutable. Nothing was written. Each table lists Opening, Middlegame, and Endgame, at 1600–1999 with the gates and the owner's side to move.

**London System (White):**

| Card | Opening | Middlegame | Endgame | Total |
|---|---|---|---|---|
| Queen's Pawn Game: London System | 75 | 445 | 5 | 525 |
| Queen's Pawn Game: Accelerated London System | 206 | 1,076 | 4 | 1,286 |
| Indian Defense: London System | 23 | 128 | 1 | 152 |
| Indian Defense: Accelerated London System | 6 | 29 | 1 | 36 |
| London System | 25 | 163 | 1 | 189 |

**Caro-Kann Defense (Black), cards of their own (at least 30):**

| Card | Opening | Middlegame | Endgame | Total |
|---|---|---|---|---|
| Advance Variation | 125 | 524 | 2 | 651 |
| Exchange Variation | 68 | 346 | 1 | 415 |
| Two Knights Attack | 88 | 222 | 2 | 312 |
| Classical Variation | 55 | 210 | 1 | 266 |
| Panov Attack | 55 | 164 | 2 | 221 |
| Hillbilly Attack | 50 | 125 | 2 | 177 |
| Tartakower Variation | 17 | 131 | 2 | 150 |
| Maróczy Variation | 41 | 99 | 1 | 141 |
| Accelerated Panov Attack | 49 | 89 | 0 | 138 |
| Breyer Variation | 36 | 42 | 0 | 78 |
| Karpov Variation | 19 | 56 | 0 | 75 |
| Main Line | 22 | 42 | 0 | 64 |
| Bronstein-Larsen Variation | 3 | 27 | 0 | 30 |

**Other Caro-Kann lines:**

- `Other_variations` holds 255 / 704 / 5 (964 in all).
- 20 smaller tags join it, from Forgacs Variation (26) down to five with 1 each.

Every card above has an exact line in the opening table.

### For the owner to confirm

- **The Caro-Kann list.** The rule gives 13 Caro-Kann cards plus Other. That adds Two Knights Attack, Panov Attack, Tartakower Variation, Breyer Variation, and Bronstein-Larsen Variation (exactly 30) to the plan's list. Is that list right, or should the threshold change?
- **Endgame packages are tiny,** 0 to 5 Puzzles each. Several Caro-Kann Endgame packages are empty, and Part 2 will show those as empty with no Start. Keep the three packages as planned, or drop or merge Endgame?
- **Other Caro-Kann lines is the largest Caro-Kann card** (about 1,160 Puzzles). Most of it is Lichess's own `Other_variations`.

## Verification

- **`OpeningsPuzzlesTest`** runs on a real database with re-tagged built-in Puzzles. It covers:
  - the side to move, the range bounds (1600 in, 1599 and 2000 out), a failed gate, and a Puzzle without a phase;
  - the Endgame phase and the Other card with a small threshold, and everything joining Other at the real threshold;
  - the names and starting lines;
  - easiest first, an unfinished Puzzle coming again, and the `failed`, `clean`, and `helped` results;
  - the package, variation, and opening percentages, other accounts, and restart;
  - Mastered Puzzles kept, removed Puzzles passed over, refusals of keys outside the catalogue, an empty package, and the index-state rebuild.
- **`OpeningsPuzzlesControllerTest`** covers the response shapes, `409` and `404`, validation before the session, refused cross-origin writes, and a disconnected session.
- **`OpeningTableTest`** checks the kept UCI lines.
- **`DatabaseFoundationTest`** now expects schema version 39.
- **Gate:** `node scripts/verify.mjs` passes.
