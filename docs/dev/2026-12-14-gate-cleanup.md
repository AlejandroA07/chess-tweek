# Gate cleanup

Owner request, 2026-12-14: review what the gate checks, remove what adds no value, and add what does.

## Review

Every remaining step catches real problems: the locked install (lockfile drift), the type check and build (the only TypeScript check, and the shipped interface), Vitest (379 tests), type-aware ESLint, the Playwright browser tests, and Maven (760 tests, including `ArchitectureTest`).

## Removed

- **The course puzzle selector and its tests.** `scripts/select-course-puzzles.mjs` was a one-off tool that picked candidates for the Grandmaster Thinking Method course, retired on 2026-12-10 (`2026-12-10-thinking-guide-course-cleanup.md`). The app never ran it. The script, its test, and its steps in the gate and the Windows job are gone. The app's own import of the Lichess puzzle file is `training.internal.library.LichessPuzzleImporter`.
- **The Windows job's `git diff --check`.** CI starts from a clean checkout, so that check never saw anything.

## Changed

- **CI checks the change itself for whitespace errors.** Both jobs run `git diff --check HEAD^1 HEAD` on every run: for a pull request, its merge against the base; for `main`, the merge commit. A docs-only pull request still runs only this. The gate keeps its own `git diff --check`, which checks uncommitted work locally.

## Added

- **Java compiler warnings fail the build**, as frontend lint warnings already do. `pom.xml` compiles with `-Xlint:all` and `failOnWarning`. The 26 existing warnings were fixed in the code, none turned off:
  - 20 exception classes had no `serialVersionUID`; each now declares one.
  - 3 documentation comments were attached to nothing: two on record components (now line comments) and one duplicate in `TacticDetector` (removed).
  - 3 try-with-resources blocks in `DatabaseFoundationTest` never used their resource; they now call `close()` directly, with the same meaning.
- Checked on purpose: a file with a raw-type warning fails the build.

## Not done

- **Dependabot alerts** are a repository setting, not a gate step; the owner can turn them on under Settings, Code security.
- **Faster backend tests:** each test starts the app on a new SQLite file and runs all 42 migrations. Migrating once per run and copying the file per test could cut the backend's 97 seconds substantially; it is a larger test refactor for its own branch.
