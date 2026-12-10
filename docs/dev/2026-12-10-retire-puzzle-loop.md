# Openings Puzzles: retiring Puzzle Loop (Part 3)

Scope and owner decision 8: `docs/planning/14-openings-puzzles.md`. Openings Puzzles replaced Puzzle Loop. Part 2 removed its frontend page and redirected its address (`2026-12-10-openings-puzzles-pages.md`). This part removes the rest. It is built on `feature/openings-puzzles-pages`, so Part 2 must merge first.

## What is removed

- **The API:** `PuzzleLoopController` (`/api/training/puzzle-loop…`), which now answers 404, and the `loop_no_position` error code on both sides (`TrainingErrorCodes`, `trainingErrorCodes.ts`).
- **The service and store:** the public `PuzzleLoop` and `PuzzleLoopPositions` interfaces, the `training.internal.loop` package (`PuzzleLoopService`, `PuzzleLoopPositionService`, `LoopLine`), and `JdbcPuzzleLoopStore`.
- **The position collection:** `composition.puzzleloop.LoopPositionCollection`, which read analyzed games at startup and after each analysis.
- **The tests:** `PuzzleLoopPersistenceTest`, `PuzzleLoopControllerTest`, and `LoopPositionCollectionTest` went with the code they tested (23 tests).
- **The data:** migration V41 drops the five tables of V28 and V29:
  - `training_loop_answer`
  - `training_loop_decision`
  - `training_loop_exercise`
  - `training_loop_collection`
  - `training_loop_game_position`

## Review fixes (before the pull request)

- **A schema check:** the database foundation test now asserts that no `training_loop_*` table remains after V41.
- **Leftover frontend pieces removed:**
  - the unused catalog loader (`loadCatalog` and its types);
  - the routine prompts, move choice, and help-level storage in `thinkingPracticeParts.tsx`, which only Puzzle Loop used;
  - the "What you are practising" and source styles in `ThinkingPractice.module.css`.
- **Comments:** stale ones naming Puzzle Loop are corrected.
- **For later:** the catalog endpoint `GET /api/training/thinking-practice` has no interface user now. It is added to the old Guided Reasoning backend cleanup listed in the delivery plan.

## What stays

- **`gamereview.AnalyzedGames`**, which the collection used, belongs to Game Review and has its own tests.
- **The Thinking Practice catalog and its routine**, which Guided Game still uses. The old Guided Reasoning endpoints remain listed for a later cleanup in the delivery plan.
- **A Guided Game test** listed `training_loop_exercise` among the tables a guided game must never touch. It now checks `training_openings_puzzle_attempt` instead.

## The owner's data

Read-only on the owner's database (2026-12-10), Puzzle Loop held:
- 35 collected positions, copied from analyzed games, which are not touched;
- no exercises, decisions, or answers.

So V41 deletes only those 35 copies.

V41 was checked on a consistent backup copy of the owner's database:
- Flyway validated all 41 migrations and applied V41;
- the app started, and the page answered;
- `/api/training/puzzle-loop` answered 404, and no `training_loop` table remained.

The copy was then deleted.

## Verification

- `node scripts/verify.mjs` passes: 709 backend tests (732 before, less the 23 Puzzle Loop tests) and 348 frontend tests.
- `DatabaseFoundationTest` expects schema version 41 and no `training_loop_*` table.
