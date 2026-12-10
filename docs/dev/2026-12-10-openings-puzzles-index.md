# Openings Puzzles: index, progress, and API (Part 1)

Scope and owner decisions: `docs/planning/14-openings-puzzles.md`. This part is backend only. It has no page yet; Part 2 adds the pages and renames Puzzle Loop, and Part 3 retires Puzzle Loop.

## What is indexed

A package is one variation and one phase: `opening` or `middlegame`, the Lichess phase Themes. Endgame Puzzles are left out (owner decision, 2026-12-10, after the measured sizes below showed 0 to 5 per variation). A Puzzle joins a package when it meets every one of these:

- **Current:** it is in the current library (`training_puzzle_current`).
- **Rating:** 1600 to 1999 (`OpeningsPuzzles.LOW_RATING` and the exclusive `HIGH_RATING`).
- **Quality gates:** the guided-course gates, as in the variation packages: rating deviation at most 90, popularity at least 80, at least 200 plays.
- **Owner's side to move (owner decision 2):** White for a London tag, Black for a Caro-Kann tag. The stored `position_fen` is the position after the setup move, so its side to move is the solver's side.
- **Opening tag:** one of the variation's Lichess opening tags.

The cards come from these tags:

- **London System (five cards, owner decision 5):** `Queens_Pawn_Game_London_System`, `Queens_Pawn_Game_Accelerated_London_System`, `Indian_Defense_London_System`, `Indian_Defense_Accelerated_London_System`, and the family tag `London_System`, which holds the family's `Other_variations` and `Poisoned_Pawn_Variation`. They are listed in that order under the owner's names.
- **Caro-Kann Defense (owner decision, 2026-12-10, replacing decision 6):** every `Caro-Kann_Defense_…` variation tag with at least one Puzzle is a card of its own, largest first, however few Puzzles it has. Lichess's own `Caro-Kann_Defense_Other_variations` is the **Other Caro-Kann lines** card, always listed last. There is no threshold and no grouping.

A Puzzle with several matching tags counts in each matching variation. Packages run easiest first, then by Puzzle ID (owner decision 3). No package is capped: every Puzzle that meets the conditions is in it.

## Names and starting positions

A variation's name and starting line come from the bundled Lichess opening table, offline. `OpeningTable` now keeps each named line's moves in UCI (`OpeningTable.lines()`). The service picks:

1. the shortest line whose whole name gives the variation's tag through `VariationPuzzles.tagKey`;
2. if there is none, the shortest line whose name before a comma does;
3. for Other Caro-Kann lines, or a Caro-Kann tag with no line, the family's line, 1.e4 c6. A tag the table does not name is shown under the library's name for it.

The London cards use the owner's names. The London System card (the family tag, which also holds `Other_variations` and `Poisoned_Pawn_Variation`) starts from the table's own "London System" position, 1.d4 Nf6 2.Nf3 g6 3.Bf4. The plan's sketch said "Other entries use the family's base position (1.d4 Bf4 …)", but 1.d4 then 2.Bf4 is not a position on its own, and 1.d4 d5 2.Bf4 is already the Accelerated London card, so the family's named position is used. The plan's sketch also said "1.d4 Nf6 2.Bf4" for Indian Defense: London System. That line is the Accelerated one. The table names Indian Defense: London System at 1.d4 Nf6 2.Nf3 e6 3.Bf4, and that position is used.

## Index rebuilds

The index lives in `training_openings_puzzle_member` and `training_openings_puzzle_count` (migration V39). It is derived data, rebuilt in two cases:

- after every Puzzle import, from `PuzzleCategoryIndex.refreshCounts()`, with the ladders and the variation packages;
- at startup, by `OpeningsPuzzleIndexRefresh`, when `training_openings_puzzle_index_state` was built with different rules. The rules are the rules version, the rating range, and the catalogue (the London tags and the Caro-Kann family, stored as text), so a catalogue change rebuilds the index without a manual version bump. With no change, a start costs one query. A failed build is logged and never stops the application starting.

So changing `LOW_RATING`, `HIGH_RATING`, the catalogue, or `INDEX_RULES_VERSION` rebuilds the index on the next start. The migration itself only creates the tables. The first start after it builds the index, which took about 6 seconds on the owner's library (measured read-only, below).

## Progress

- **Start:** a package's next Puzzle is its first one, in package order, that the account has not done and that is still current. It is started as an ordinary category attempt of the shared Puzzle training (owner decision 7). Wrong Moves, hints, Show solution, and Solve Time therefore update the Puzzle Training Lists, and a Mastered Puzzle is not skipped.
- **What is stored:** `training_openings_puzzle_attempt` (migration V40) links every attempt the account starts from a package to that package and Puzzle. Nothing else is stored, and no read writes.
- **When a Puzzle counts as done:** once any of its linked attempts is completed in the shared player. Its result is the earliest completed linked attempt's, which never changes until a restart, because a finished attempt never changes. The values are:
  - `clean`: no wrong move, no hint, no Show solution;
  - `helped`: solved after a hint or a wrong move;
  - `failed`: finished with Show solution.

  An abandoned or unfinished attempt is not done, so the same Puzzle comes again. Attempts on the same Puzzle started elsewhere (Puzzles, repetition) do not count.
- **Why progress is read from the attempts:** the attempt is finished through the existing Puzzle endpoints, so Openings Puzzles does not reach into the Puzzle attempt flow. Reading the result from the linked attempts means two overlapping starts of the same Puzzle (a double click, two tabs) can never lose a result, and the GET endpoints change nothing. The review of PR #127 found both problems in the first design, which kept one attempt per Puzzle and copied its result on each read.
- **Percentages:**
  - **Package:** done Puzzles over the package size, rounded down. Solved clean uses the package size too, so "done" and "done well" read on the same scale.
  - **Variation:** the average of its non-empty packages. A small variation with an empty Opening or Middlegame package would otherwise stay below 100% for good.
  - **Opening:** done Puzzles over all its packages.

  Only Puzzles still in the package count.
- **Restart** clears one package's rows for the account. It never touches the Training Lists.

This differs from the plan's storage sketch, which had a progress table with `first_result` and `finished_at_ms`. The link table holds the same facts without copying them. A member index on `(variation_key, phase, puzzle_id)` keeps the done counts fast as progress grows.

**Migration V40.** The owner's app had already applied the first V39 on 2026-12-10, before these review fixes. Editing V39 in place changed its checksum, and Flyway then refused to start the app. V39 is restored byte for byte as applied, and the fixes are in V40:
- it creates the attempt link table, keeping the attempts any V39 progress rows named, then drops the progress table;
- it adds the member index;
- it recreates the index state with the catalogue column, so the next start rebuilds the index.

This was checked on a copy of the owner's database: V39 validated, V40 applied, the app started, and the index built in about 3 seconds with 6,035 Puzzles. Applied migrations are never edited again.

## API

All under `/api/training/openings-puzzles`, for the connected account. Writes are same-origin POSTs. The variation key (`[A-Za-z0-9_-]{1,120}`) and the phase (`opening|middlegame`) are validated before the session is checked. The catalogue decides whether a valid key is a card. All SQL is parameterized.

| Method and path | Answer |
|---|---|
| `GET /api/training/openings-puzzles` | `low`, `high`, and both openings (`key`, `name`, `side`, `percentDone`), each with its variations (`key`, `name`, `puzzles`, `percentDone`) and two packages (`phase`, `puzzles`, `done`, `solvedClean`, `percentDone`, `percentSolvedClean`) |
| `GET …/variations/{key}` | `opening`, `low`, `high`, `variation`, `startingLine` (UCI and SAN), and `startingFen`; `404 pattern_not_found` when the key is not a card |
| `POST …/variations/{key}/{phase}/attempts` | `201` with `attempt` (no solution), `position` in the package, and the package's `progress`; `409 ladder_complete` when every Puzzle is done; `404 pattern_not_found` when the key is not a card |
| `POST …/variations/{key}/{phase}/restart` | `204`, or `404 pattern_not_found` |

The error codes are the existing ones, so the shared player handles a finished package as it handles a finished ladder.

## Measured package sizes (owner's library, 2026-12-10)

The sizes were measured on the owner's library (`var/chess-tweek.db`, 2026-11-01 snapshot) with the index query run as a read-only `SELECT` on the database opened immutable. Nothing was written. The tables list Opening and Middlegame at 1600–1999, with the gates and the owner's side to move. Endgame counts were 0 to 5 per variation, and after seeing them the owner dropped Endgame.

**London System (White):**

| Card | Opening | Middlegame | Total |
|---|---|---|---|
| Queen's Pawn Game: London System | 75 | 445 | 520 |
| Queen's Pawn Game: Accelerated London System | 206 | 1,076 | 1,282 |
| Indian Defense: London System | 23 | 128 | 151 |
| Indian Defense: Accelerated London System | 6 | 29 | 35 |
| London System | 25 | 163 | 188 |

**Caro-Kann Defense (Black), every variation a card, largest first, Other last:**

| Card | Opening | Middlegame |
|---|---|---|
| Advance Variation | 125 | 524 |
| Exchange Variation | 68 | 346 |
| Two Knights Attack | 88 | 222 |
| Classical Variation | 55 | 210 |
| Panov Attack | 55 | 164 |
| Hillbilly Attack | 50 | 125 |
| Tartakower Variation | 17 | 131 |
| Maróczy Variation | 41 | 99 |
| Accelerated Panov Attack | 49 | 89 |
| Breyer Variation | 36 | 42 |
| Karpov Variation | 19 | 56 |
| Main Line | 22 | 42 |
| Bronstein-Larsen Variation | 3 | 27 |
| Forgacs Variation | 1 | 24 |
| Campomanes Attack | 7 | 17 |
| Endgame Offer | 4 | 17 |
| Goldman Variation | 4 | 17 |
| Euwe Attack | 4 | 12 |
| von Hennig Gambit | 1 | 15 |
| Gurgenidze System | 5 | 9 |
| Alekhine Gambit | 3 | 10 |
| Modern Variation | 3 | 6 |
| Rasa-Studier Gambit | 1 | 7 |
| Apocalypse Attack | 1 | 5 |
| De Bruycker Defense | 0 | 6 |
| Gurgenidze Counterattack | 0 | 4 |
| Ulysses Gambit | 1 | 3 |
| Hector Gambit | 0 | 3 |
| Alien Gambit | 0 | 1 |
| Edinburgh Variation | 1 | 0 |
| Finnish Variation | 1 | 0 |
| Masi Variation | 1 | 0 |
| Other Caro-Kann lines (`Other_variations`) | 255 | 704 |

Endgame Variation had a single Endgame Puzzle and nothing else, so it has no card now. That makes 33 Caro-Kann cards in all. The owner confirmed on 2026-12-10 that Other Caro-Kann lines is right as it is.

## Verification

- **`OpeningsPuzzlesTest`** runs on a real database with re-tagged built-in Puzzles. It covers overlapping starts and other accounts never counting, and:
  - the side to move, the range bounds (1600 in, 1599 and 2000 out), and a failed gate;
  - Endgame Puzzles left out, a one-Puzzle variation as its own card, and the Other card;
  - the names and starting lines;
  - easiest first, an unfinished Puzzle coming again, and the `failed`, `clean`, and `helped` results;
  - the package, variation, and opening percentages, other accounts, and restart;
  - Mastered Puzzles kept, removed Puzzles passed over, refusals of keys outside the catalogue, an empty package, and the rebuild when the rules or catalogue change.
- **`OpeningsPuzzlesControllerTest`** covers the response shapes, `409` and `404`, validation before the session (including a refused `endgame` phase), refused cross-origin writes, and a disconnected session.
- **`OpeningTableTest`** checks the kept UCI lines.
- **`DatabaseFoundationTest`** now expects schema version 39.
- **Gate:** `node scripts/verify.mjs` passes.
