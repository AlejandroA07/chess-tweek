# Fork families: the page, and families by forking piece

Stage 9B Part 2 (`docs/planning/17-pattern-families.md`, owner decisions 7 to 9 of 2026-12-14). Part 1 (`2026-12-14-fork-families-backend.md`) grouped fork puzzles by the exact moves before the fork and the fork itself, which gave 701 families. Seeing that, the owner chose one family per forking piece and placed the page under Training.

## Families by forking piece (backend)

- `JdbcPatternFamilyStore.rebuildPackages` groups by the forking piece read from each stored fingerprint (the piece letter after the moves before the fork). The family keys are `knight`, `queen`, `rook`, `bishop`, `pawn`, and `king`. The fingerprints are unchanged, so finer families can be offered later without fingerprinting again (plan, "Choose how alike").
- At startup, before the web server accepts requests, the packages are also rebuilt when they are stale: a stored family is not one of the six piece names (built as exact patterns under Part 1), or fingerprints exist but no package was built (the app stopped between the fill and the rebuild). Nothing is fingerprinted again, so a library built under Part 1 regroups in a moment. A place kept in a family that no longer exists is removed by the rebuild. The rules version stays 1: the chess rules did not change. (A first version of this part raised it to 2 to force the regroup; the review showed that lost the regroup if the app stopped between the fill and the rebuild, and recomputed every fingerprint for no reason.)
- Migration V43 is unchanged: it is already on `main`, and changing an applied migration stops the application starting.
- Measured on the owner's library (2026-11-01 snapshot, rated 1500–2299): six families and 24 packages holding 151,986 puzzles, 87% of the fork puzzles in that range. Knight forks 59,193, Queen forks 52,949, Rook forks 14,687, Bishop forks 14,046, Pawn forks 10,780, King forks 331.

## The page (frontend)

The visual rules are in `docs/app-material/DESIGN.md`, "Fork families".

- **Training.** The sub-menu and the Training Dashboard gain Fork families after Openings Puzzles. The dashboard now has five cards, in a row of three and a centred row of two (`columns={3}`, as on the main Dashboard). The card's status line is "6 families by forking piece".
- **Routes** (`trainingRoutes.ts`): `#/training/fork-families`, `#/training/fork-families/{family}`, and `#/training/fork-families/{family}/{band}`, with the family and band checked against allowlists; anything else is not a Training route.
- **The Fork families page:** the shared dashboard cards, one per family, largest first, with each band's size as the description and the family's size as the status line.
- **A family's page:** a package card per shown band with the place in words ("At puzzle 34 of 25,659. Last rating 1612." or "Not started."), Start or Continue, and Restart with an inline confirmation ("Keep my place" / "Restart package").
- **A package:** the shared puzzle player with "Puzzle 35 of 25,659" beside the board and "Next fork". When nothing is left after the place, it says so and offers the way back to the family.
- The client (`forkFamiliesApi.ts`) checks every response against the allowlisted families and bands, and reads a finished package as `ladder_complete`, the code the backend shares with pattern ladders.
- Like Openings Puzzles, the pages need the Lichess connection, because the place is kept per account.

## Tests

- `PatternFamilyTest`: knight forks with and without a check before them are one family; pawn forks are another; stale packages and a place in an old family are regrouped and removed on the next start without fingerprinting again; fingerprints left without packages are grouped on the next start; the rest as in Part 1.
- `ForkFamilies.test.tsx`: the family cards in order with their bands and sizes, the empty state, a failed load with Try again, a family's package cards with the place in words, a hidden band without a card, the Restart confirmation and its focus, the player's place and "Next fork" to the end of a package, and the connection request.
- `ThinkingPractice.test.tsx` and `App.test.tsx`: the routes, the five dashboard cards with the new status line, and the Training sub-menu.

## Not checked by hand

The pages were not opened in the running app: that needs the owner's Lichess session. Owner check: start the app (the first start after Part 1 and this part fingerprints the library once, about 10 s); open Training → Fork families and confirm the six families with their band sizes; open Knight forks, start the 1500–1699 package, and confirm "Puzzle 1 of …", that the first puzzles have few pieces, and "Next fork"; go back and confirm "At puzzle … of …"; restart the package and confirm it says "Not started.".
