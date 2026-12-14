# Fork families: backend

Stage 9B Part 1 (`docs/planning/17-pattern-families.md`, owner decisions 2026-12-14). Fork puzzles where the same pieces do the same thing are grouped into families, and each family into rating packages, so they can be played back to back. This part is the backend only; the page is Part 2.

## Rules

- **Family key** (`training.internal.families.ForkFingerprints`): the solution's moves before the fork, each as its piece, `x` for a capture, `=` and the piece for a promotion, and `c` for check, joined by `.` and ended by `_`; then the forking piece, `x` when it captures, `-`, and the targets from the most valuable (`k q r b n`); then `-m` when the fork wins by mate. Examples: `n-kq` (a knight forks king and queen at once), `qxc.kx_n-kq` (queen takes with check, king takes, knight forks king and queen), `r-kb-m` (a rook check that hits a bishop and wins by mate). Squares are left out, so the same pattern anywhere on the board, and for either colour, is one family.
- **The fork:** the solver's first move that lands a piece attacking at least two enemy pieces worth a knight or more, each the king, worth more than the forking piece, or undefended (the Game Review fork test), followed by one of:
  1. the solver capturing on one of those squares;
  2. the solver capturing, on the fork square, a piece worth more than the forking piece (the forking piece is taken and the recapture wins, for example Nc7+ Qxc7 Bxc7);
  3. mate at the end of the solution, when the fork gave check (its own family, marked `-m`);
  4. nothing: the fork is the solution's last move (Lichess ends a puzzle once the win is clear).
- **Packages:** 1500–1699, 1700–1899, 1900–2099, and 2100–2299 (`PatternFamilies.Band`). A package holds every quality-gated fork ladder Puzzle of its family in its band, and is shown only with at least 10.
- **Order:** fewest pieces on the board at the start, then the shorter solution, then the lower rating, then Puzzle ID.
- **Two splits the owner tried before deciding:** `x` when the forking move captures, and the move shapes before the fork, were both part of the fingerprints the owner tried on Lichess on 2026-12-14. `-m` (wins by mate) is new with rule 3 and recorded in decision 6.
- **As for pattern ladders:** Mastered Puzzles are skipped; each account, family, and band keeps its place; restart forgets the place only; attempts are ordinary category attempts, so they update the Training Lists. The place moves when a Puzzle is started, so a Puzzle left unfinished is not shown again until the package is restarted.
- `ForkFingerprints.RULES_VERSION` (1) must be raised by any change that can change a key; stored fingerprints of an older version are computed again on the next start.

## Storage (migration V43)

- `training_puzzle_family_fingerprint (motif, puzzle_id)`: the rules version, family key (NULL without a fork), pieces, and solution length.
- `training_puzzle_family_member`: the members of every shown package, keyed in play order, so the next Puzzle is one primary-key seek.
- `training_puzzle_family_package`: the size of every shown package (at least 10 by a CHECK).
- `training_puzzle_family_progress`: each account's place per family and band.

Fingerprints need the chess rules, so V43 only creates the tables. `PatternFamilyRefresher` fills them, in batches of 500, for the fork ladder Puzzles rated 1500–2299 that have no fingerprint of the current rules version, then rebuilds the members and package sizes from the fingerprints and the ladder index:

- **After every import, inside the import.** `PuzzleCategoryIndex.refreshCounts()` publishes `PuzzleLibraryChanged`, and the refresher handles it in the same transaction, as the ladder index is rebuilt. Only the import's new Puzzles need fingerprints. A storage failure fails the import, as a failed ladder rebuild does.
- **At startup, only when fingerprints are missing:** once after V43, and after a rules change. It runs after the migrations and before the web server accepts requests (`SmartInitializingSingleton`), so the first start after V43 is about 10 s longer and no request can race it. Otherwise startup writes nothing. A failure is logged and never stops the application; the next start tries again.

A first version filled on a background thread. The full gate showed why that is wrong: a request that reads and then writes fails at once with `SQLITE_BUSY` when another connection commits in between, so a second writer could break any training action while it ran. Filling inside the import, and at startup before any request, leaves one writer at a time.

## Measured on a copy of the owner's library

2026-11-01 snapshot, on the owner's Mac:

- The first start after V43 fingerprinted 175,215 fork Puzzles in 10.4 s, including the rebuild, before the web server started, so that start took 11.4 s instead of about 1.6 s. The next start did no fingerprint work and wrote nothing.
- Share without a family, for the fork ladder Puzzles rated 1500–2299 that this part fingerprints: 23,229 of 175,215 (13%) have no fork under these rules. Counting also the Puzzles whose family has no shown package in their band, 64,337 (37%) are in no shown package; 110,878 (63%) are. Over all fork ratings, the investigation script measured 7.8% without a fork (23.5% before rules 2 to 4); that figure is from the script, not this code.
- Left out on purpose: the investigation also found misses where a forked piece is defended and worth no more than the forking piece, or is a pawn. The Game Review target test is kept, so these stay without a family.
- 701 families have at least one shown package: 1,676 packages holding 110,878 Puzzles. Per band: 614 packages (53,665 Puzzles) at 1500–1699, 472 (30,194) at 1700–1899, 405 (20,263) at 1900–2099, and 185 (6,756) at 2100–2299. 173 families have a package in all four bands; 46 families (6,640 Puzzles) win by mate.
- Examples: `qxc.kx_n-kq` holds 892, 489, 347, and 86 Puzzles; `rc.k_n-kr` 266, 207, 115, and 18 (the last band is hidden).
- The next-Puzzle query is a primary-key search with key lookups for the current and Mastered checks.

## Endpoints

All require the connected owner session. Writes are same-origin `POST`s, and inputs are checked against allowlists before the session is authorized. Every response is `no-store`.

- `GET /api/training/puzzles/families/{motif}`: `motif` and the families, largest first, each with its shown packages (`key`, `low`, `high`, `puzzles`). `404 pattern_not_found` for a motif without families (only `fork` has them).
- `GET /api/training/puzzles/families/{motif}/{family}`: the family's shown packages with the account's place. `404 pattern_not_found` for an unknown family.
- `POST /api/training/puzzles/families/{motif}/{family}/{band}/attempts`: starts the next Puzzle and returns the attempt (without its solution) and the new place. `409 ladder_complete` when nothing is left; `404 pattern_not_found` for a package that is not shown.
- `POST /api/training/puzzles/families/{motif}/{family}/{band}/restart`: `204`, or `404 pattern_not_found`.

Band keys are `1500-1700`, `1700-1900`, `1900-2100`, and `2100-2300` (upper bound exclusive). The error codes are the pattern ladder's, which mean the same, so the frontend needs no new code.

## Tests

- `ForkFingerprintsTest`: real Lichess Puzzles checked by hand: a direct fork, a lead-in, the same fork for the other colour on a turned board, each of the four rules, no fork, and an unplayable solution.
- `PatternFamilyTest`: shown packages of at least 10 quality Puzzles, the play order, resume per account, the end, restart, unknown and hidden packages, the Mastered skip, an attempt updating the Training Lists, a real snapshot import adding its Puzzles (checked to fail without the import signal), and missing or older fingerprints filled on the next start.
- `PatternFamilyControllerTest`: responses, no solution in the attempt, error codes, input rejected before authorization, cross-origin writes refused, disconnected sessions denied, and storage failures as `training_unavailable`.
- `PatternFamilyMigrationTest`: V43 leaves an existing library untouched, starts empty, and refuses another motif, a band that does not exist, and a package under 10. `DatabaseFoundationTest` now counts 43 migrations.
