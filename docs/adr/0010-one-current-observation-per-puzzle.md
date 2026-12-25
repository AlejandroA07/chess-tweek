# One current observation per Puzzle

The full Lichess corpus (about 6.2 million Puzzles) keeps exactly one current observation per Puzzle (`training_puzzle_current`) and integer category memberships (`training_puzzle_category_member`). A refresh updates observations in place and records which import last confirmed each Puzzle; built-in Puzzles keep their pinned observations. Random and category selection pick a uniform point in the stored ID range and seek the first Puzzle at or after it on a primary key.

Import is an explicit Admin action: one `HEAD` to check, then a resumable download verified by size, a full zstd integrity check, and SHA-256, imported in chunks whose cursor commits with the chunk. Startup never contacts Lichess. A Puzzle missing from a newer snapshot is removed only when nothing references it; a conflicting immutable position or solution keeps the stored Puzzle and is reported; the compressed source is deleted only after verification.

Since 2026-12-25 (#238) the import can store a filtered part of the snapshot, and the newest verified source file is kept so the filter can change without another download (`docs/specs/puzzle-library-filter.md`).

## Considered options

- Random keys per Puzzle: the import fell from about 20,000 to 5,000 records a second by two million rows.
- `ORDER BY RANDOM()`: scans the corpus.
- Observations per snapshot: multiplies storage on every refresh.

Reopen when rating or theme history across snapshots is needed, or ID-order sampling becomes too uneven for a category.
