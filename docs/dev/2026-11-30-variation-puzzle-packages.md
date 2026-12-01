# Study this variation, part 4c: the two puzzle packages

Stage 10 Part 4c adds the variation's puzzle packages to the study page (`docs/planning/03-delivery-plan.md`, Stage 10, "Decisions (owner, 2026-11-27)"): "two puzzle packages of the variation, Opening and Middlegame, rated 1800–2199, with the guided-course quality gates, hardest first, remembering the owner's place like pattern ladders, and counting in the Training Lists". No dependency was added.

## Which puzzles

- **The variation's opening:** the deepest position along the variation that the bundled Lichess opening table names, such as "Caro-Kann Defense: Advance Variation, Short Variation". This works offline.
- **Matching puzzles to the opening:** Lichess tags each Puzzle with an opening family and a variation, written as names with spaces turned into underscores and other punctuation dropped (`VariationPuzzles.tagKey`):
  - "Caro-Kann Defense: Advance Variation" becomes `Caro-Kann_Defense_Advance_Variation`.
  - Sub-variations after a comma are not tagged, so a name with a variation level uses that variation's Puzzles. A name with a comma but no colon ("London System, with Be2", 31 names in the table) has no variation level, so its family ends at the comma and the family's Puzzles are used.
  - **No family fallback (owner decision, 2026-12-01):** a variation never uses its family's Puzzles. When Lichess has no tag for the variation, the panel says the library has no puzzles tagged with it and offers no package; when the tag exists but no Puzzle qualifies, both cards say they are empty. The first version fell back to the family and said so.
  - Some names differ in the puzzle tags. The table's London System is tagged `Queens_Pawn_Game_London_System`, and both tags exist in the library. The panel names the source it used.
- **Phase:** the Lichess Theme `opening` or `middlegame`.
- **Rating and quality:** rated 1800–2199, with the guided-course quality gates: rating deviation at most 90, popularity at least 80, and at least 200 plays.
- **Order:** the highest rating first, then the higher Puzzle ID.
- **Cap (owner decision, 2026-11-30, after PR #86):** a package holds at most its 1,000 hardest Puzzles in that order. Migration V25 trims the existing index, and the rebuild after every import applies the same cap (`PuzzleCategoryIndex.trimVariationPackages`). On a copy of the owner's library, V25 took 0.2 seconds and left 186,660 rows. The Caro-Kann Defense family and the Advance Variation's Middlegame package now hold 1,000 each. The Advance Variation's Opening package (243) and the London System packages (101 and 515) are unchanged.
- **Skipped:** Puzzles the account has Mastered, as in pattern ladders.
- **Place:** each account and package keeps its place (the last presented Puzzle's rating and ID, and its position). Restart forgets the place only.
- **Attempts:** ordinary category attempts of the shared Puzzle engine. Wrong moves, hints, Show solution, and Solve Time update the Training Lists as for every other Puzzle.

## Storage (migration V24)

- Three tables, the same pattern as the ladder index:
  - `training_puzzle_variation_member`: the qualifying members per opening category and phase, keyed in rating order;
  - `training_puzzle_variation_count`: the package sizes;
  - `training_puzzle_variation_progress`: each account's place.
- The index is rebuilt in `PuzzleCategoryIndex.refreshCounts()`, which runs after every import. Selection joins `training_puzzle_current`, so a Puzzle removed by a later import is never served.
- The rebuild starts from the Puzzles that pass the rating range and gates. Their opening tags are split from the current observation and matched to their categories through the existing `(kind, classification_key)` index.
- The first version started from the opening categories' members instead. It took 3 minutes 17 seconds on a copy of the owner's library (2026-11-01 snapshot, 6,193,530 Puzzles). The rewrite takes 2.8 seconds and gave the identical index (same digest of all 245,944 rows).
- Measured on that copy:
  - 245,944 index rows in 2,463 packages, about 7 MB.
  - The next-Puzzle seek in the largest Caro-Kann package took 6 ms.
  - Package sizes: Caro-Kann Defense family 1,419 Opening and 5,582 Middlegame; Advance Variation 243 and 1,065; Classical Variation 72 and 384; Queen's Pawn Game: London System 101 and 515; London System family 34 and 198.

## Endpoints

- `GET /api/study/puzzles?from=&moves=` returns:
  - the line's deepest named opening;
  - the source category used (kind, tag, display name), or null;
  - the two packages with their range, sizes, and the account's place.
- `POST /api/study/puzzles/{kind}/{tag}/{phase}/attempts` starts the next Puzzle and returns the attempt (without its solution) and the place. A used-up package answers `409 ladder_complete`, so the shared player shows its end action.
- `POST /api/study/puzzles/{kind}/{tag}/{phase}/restart` answers `204`.
- The kind is `opening_family` or `opening_variation`, and the phase is `opening` or `middlegame`. The tag must be letters, digits, underscores, or hyphens. Writes are same-origin, and input is validated before the session check.

## Interface

- On the study page, "Puzzles of this variation" sits after the Masters games. It has two package cards in the pattern-ladder style: Start or Continue, and Restart with an inline confirmation.
- Playing a package uses the shared Puzzle player at `#/openings/study[/from/{fen}][/line/{uci,...}]/puzzles/{opening|middlegame}`. Its back link returns to the variation, it shows a "Package" fact, and "Back to the variation" appears when the package is used up.
- The rules are in `docs/app-material/DESIGN.md`, "Study this variation view".

## Tests

- `VariationPuzzlesTest` (real database, built-in Puzzles re-tagged):
  - tag names, including an apostrophe and an accent;
  - the rating range and the gates;
  - a variation never falling back to its family (an empty tagged variation, an untagged variation), and the family's own name;
  - unknown openings;
  - hardest first, with equal ratings by ID;
  - resume per package and account, the end of a package, and restart;
  - the Mastered skip;
  - an attempt changing Training List state.
- `VariationPuzzlesControllerTest`: the opening named offline from the line, no named opening, starting, a used-up package, restart, and validation and same-origin checks before the session.
- `VariationPuzzles.test.tsx`: both cards with Continue links and Restart with confirmation; a failed load with retry, a library without puzzles, and a variation without its own puzzles that offers no family packages; and playing a package with the shared player to its end, with the links back to the variation.
- `OpeningStudy.test.tsx`: the study route with the puzzle suffix.
- `VariationPuzzlesTest` also checks the cap with a cap of 2: the hardest two remain.
- `DatabaseFoundationTest`: 25 migrations.

## Security checklist

- **Authorization:** every endpoint needs a connected session. Places are stored per account.
- **Request forgery:** starting and restarting are same-origin POSTs.
- **Input:** the line is replayed on the server. The kind and phase come from allowlists, and the tag is bounded and checked before the session is authorized. All SQL is parameterized.
- **Outbound requests:** none. Everything is local.
- **Not applicable:** uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not played a package yet. Migration V24 was timed only on a copy of the owner's database, which was deleted afterwards.
