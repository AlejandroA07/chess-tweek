# Puzzle library filter and storage

Owner decisions of 2026-12-25 for issue #238: keep the whole Lichess puzzle snapshot, or only the puzzles the owner trains, and give the space back. Work still to do is in the issue.

## Owner decisions

1. **Download whole, store filtered.** Lichess offers one file. The import downloads all of it, filters while reading it, and stores only the chosen puzzles. The downloaded file is kept, so the filter can be changed later without downloading again.
2. **Rating and quality only.** The library is whole, or a rating range. Quality is All, Standard (rating deviation 90 or less, popularity 80 or more, at least 200 plays) or Strict (its values are set after counting), with Advanced to set the three values directly. There is no theme filter.
3. **Preview.** Before an import, the app shows how many puzzles the filter keeps and about how big the database will be.
4. **New snapshots are checked for by hand.** There is no automatic check. A new import uses the saved filter.
5. **Every feature follows the library's rating range.** Tactic patterns, Openings Puzzles and Study this variation lose their fixed ranges. Tactic patterns splits the library's range into 200-point bands from its lower end; the last band may be narrower. A Woodpecker set is the exception: once made it does not change, and its puzzles are kept (`docs/specs/woodpecker-method.md`, decision 2).
6. **Changing the library warns first.** Before a narrower filter is applied, the app says how many puzzles will be removed and which package progress and places will be reset. Then every feature's index is rebuilt.
7. **History is never lost.** A puzzle with the owner's attempts or Training List state is kept, even outside the filter.
8. **The library follows the owner's Lichess puzzle rating (2026-12-26).** With Lichess connected, this is the recommended setting and is on until the owner chooses a range. See "Automatic level".
9. **One filter (2026-12-26).** The library's filter is the only one. Tactic patterns, Openings Puzzles and Study this variation have no rating range or quality limits of their own: they use every fitting puzzle that passes the library's filter. A puzzle kept only for its history (decision 7) is not in their packages. No range is fixed in the code.

## Automatic level

- **The rating** is the Lichess puzzle rating, because the puzzles and their ratings come from Lichess. Game ratings are not used.
- **The best rating counts.** The app saves the highest puzzle rating it has seen, starting from the one at the first check, not from an older peak on Lichess. A lower rating later changes nothing: after a break Lichess tests the player again, and the rating can drop.
- **The level** is the best rating rounded down to a multiple of 50: 1690 gives 1650, and 1700 is reached only at 1700.
- **The range** runs from 200 below the level up to the level: level 1650 keeps 1450 to below 1650.
- **Use my current rating** sets the best rating back to the current one, for an owner who comes back after a break and wants easier puzzles.
- **The owner's own range always wins.** Choosing a range or all ratings turns the automatic level off. It can be turned on again at any time. Without Lichess, the owner chooses.
- **A new level** stores the library again from the snapshot kept on this Mac, without a download and without asking. Quality limits stay as chosen; Standard is recommended. While an import runs, or when that snapshot is gone, the new level waits and Settings says so.
- **When it is checked:** when the app opens with Lichess connected, and every 15 minutes while it is open. Only the local account's own Lichess rating counts, and only after a first solved puzzle.
- **The first library** still waits for the owner's preview, with the automatic level chosen. A library that was chosen before this feature keeps its range until the owner turns the automatic level on.
- Puzzles with history stay (decision 7).
- **Places at a new level:** a place in Tactic patterns moves to the new range. Study this variation starts again, because it runs from the hardest puzzle down and the new puzzles are the hardest.

## Filter

- Both ends of a range are multiples of 50. The app shows 1400–1799 and stores 1400 to below 1800.
- **A whole library has no range**, so every feature uses all ratings (decision 9). Tactic patterns then has a package for each 200 points that holds at least 10 puzzles.
- Strict is provisionally rating deviation 80 or less, popularity 90 or more and at least 1,000 plays, until the owner has seen the counts.
- With no choice made yet, the first import downloads the snapshot, then waits, so the preview comes before anything is stored.
- Only the newest verified snapshot file is kept. A library imported before this feature has no file, so its first change downloads the snapshot again.
- The database size in the preview is an estimate: 440 bytes for each puzzle, plus what the rest of the data uses now.
- A place in a package is reset when its rating band or range changes. When Tactic patterns has a single band before and after, its places move to the new one instead. Other places stay, and their "puzzle X of Y" is counted again.

## Storage

- Settings shows the database's size, the free disk space, and how much space deleted data still holds.
- **Check and compact** runs only when the owner asks. It runs SQLite's integrity check, then `VACUUM`, which rewrites the database without its empty pages. There is no size cap and no size warning.
- A database that fails the check is not rewritten. Settings says that it is damaged and points to Backups.
- Compacting needs free space of twice the live data: SQLite builds the new copy in a temporary file, then writes it through its write-ahead log (the file that holds changes before they reach the database). It is refused when there is less.
- Compacting and an import never run at the same time. Other changes wait while the database is rewritten and can fail after 15 seconds, so Settings asks the owner not to train until it finishes.
- Closing the app part way leaves the database as it was.

## Parts

1. **Storage.** Sizes, and Check and compact.
2. **Filtered import.** The saved filter, the preview, the kept file, and removal with its warning.
3. **Ranges.** Tactic patterns, Openings Puzzles and Study this variation use the library's range.
