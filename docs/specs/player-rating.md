# One rating for the whole app

Owner decisions of 2026-12-26 for issue #260: every feature follows the player's rating, and a new copy of the app works at 1500 without an account. Work still to do is in the issue.

## Owner decisions

1. **Which rating counts**, highest first: the rating set for one feature (for that feature only), the rating set in Settings, the best Lichess puzzle rating when Lichess gave one, then 1500, where Lichess starts new players.
2. **Reset** in Settings asks what to go back to: the current Lichess puzzle rating, when there is one, or 1500.
3. **No rating is worked out by the app** from puzzle results.
4. **One global range.** The level is the rating rounded down to a multiple of 50. The library keeps the puzzles from 250 below the level to 50 above it: level 1500 keeps 1250 to below 1550, and level 1650 keeps 1400 to below 1700. This saves space and keeps players near their level.
5. **Features without a rule of their own use the whole range.** A feature with a rule, such as Woodpecker, applies it to the global rating.
6. **The first library is downloaded without asking**, in the background, at Standard quality.
7. **A starter pack** ships with the app, so puzzles work before the download ends.
8. **The Dashboard says** which rating the features follow, and that 1500 is the default until Lichess is connected or a rating is set.

## Rules

- **The Lichess rating** follows `puzzle-library-filter.md`, "Automatic level": the best one seen counts, and a lower one changes nothing until a reset. Disconnecting Lichess keeps the last rating.
- **An own rating** is a whole number from 400 to 3200.
- **A reset to 1500 with a Lichess rating known** is kept as the owner's own rating, because the Lichess rating would otherwise win again. Without one, nothing is kept, so a Lichess rating read later takes over.
- **Setting or resetting the rating** turns the automatic level on. Choosing a range or all ratings for the library turns it off.
- **The starter pack** is stored when the app first opens, before the download: 5,000 puzzles from 1250 to below 1550 at Standard quality, with every theme and both openings of Openings Puzzles. `scripts/starter-pack.mjs` makes it from a Lichess snapshot (CC0). The full library replaces it, and puzzles with history stay.
- **The first download** starts seconds later. Without the internet it is tried again every 15 seconds while the app is open. It continues by itself after the app was closed or the connection was lost, but not after the owner cancelled it.
- **Later snapshots** are still downloaded only when the owner asks.
- **Places in Tactic patterns** move with the range at a new level. A range of another width starts them again.

## A rating for one feature

- **Which features:** Tactic patterns, Openings Puzzles, Study this variation, and new puzzles of the Puzzles pages (Random, Themes and Openings). Each is set on the feature's own page and can go back to the app's rating there. Settings lists the ones that differ. Repetition and Own Puzzles repeat the owner's own puzzles, so they have no rating.
- **The range** follows decision 4, from the feature's rating. The library stores it besides its own range, at the same quality. Ranges that lie inside another are stored once.
- **Only that feature uses it.** The others neither count nor serve the extra puzzles.
- **Preparing:** the library is stored again from the snapshot kept on this Mac, without a download, which took 40 to 55 seconds in a test. Until then the feature keeps the puzzles it had. With only the starter pack, or without the kept snapshot, the rating waits for the next download.
- **Going back** removes the extra puzzles, except those with history. The database file keeps its size and reuses the space; Check and compact gives it back.
- **Places** in a feature follow "Places at a new level" in `puzzle-library-filter.md`.

## Stockfish

Play a game and Practice positions suggest Stockfish's strength from the app's level. The last game's strength still comes first, so a streak goes on.

## Parts

1. The global rating, its range, the reset, the first download, and the Dashboard text.
2. The starter pack.
3. A rating per feature, and Stockfish's starting strength from the global rating.
