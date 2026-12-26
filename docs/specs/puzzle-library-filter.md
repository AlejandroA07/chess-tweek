# Puzzle library filter and storage

Owner decisions of 2026-12-25 for issue #238: keep the whole Lichess puzzle snapshot, or only the puzzles the owner trains, and give the space back. Work still to do is in the issue.

## Owner decisions

1. **Download whole, store filtered.** Lichess offers one file. The import downloads all of it, filters while reading it, and stores only the chosen puzzles. The downloaded file is kept, so the filter can be changed later without downloading again.
2. **Rating and quality only.** The library is whole, or a rating range. Quality is All, Standard (rating deviation 90 or less, popularity 80 or more, at least 200 plays) or Strict (see "Filter"), with Advanced to set the three values directly. There is no theme filter.
3. **Preview.** Before the library changes, the app shows how many puzzles the filter keeps and about how big the database will be.
4. **New snapshots are checked for by hand.** There is no automatic check. A new import uses the saved filter.
5. **Every feature follows the library's rating range.** Tactic patterns, Openings Puzzles and Study this variation lose their fixed ranges. Tactic patterns splits the library's range into 200-point bands from its lower end; the last band may be narrower. A Woodpecker set is the exception: once made it does not change, and its puzzles are kept (`docs/specs/woodpecker-method.md`, decision 2).
6. **Changing the library warns first.** Before a narrower filter is applied, the app says how many puzzles will be removed and which package progress and places will be reset. Then every feature's index is rebuilt.
7. **History is never lost.** A puzzle with the owner's attempts or Training List state is kept, even outside the filter.
8. **The library follows the app's rating (2026-12-26).** This is the recommended setting and is on until the owner chooses a range. See "Automatic level", and `player-rating.md` for which rating that is.
9. **One filter (2026-12-26).** Tactic patterns, Openings Puzzles and Study this variation have no quality limits of their own, and use the library's range unless the owner gave the feature its own rating (`player-rating.md`, "A rating for one feature"). They use every fitting puzzle in that range that passes the library's filter. A puzzle kept only for its history (decision 7) is not in their packages. No range is fixed in the code.

## Automatic level

- **The rating** is the Lichess puzzle rating, because the puzzles and their ratings come from Lichess. Game ratings are not used.
- **The best rating counts.** The app saves the highest puzzle rating it has seen, starting from the one at the first check, not from an older peak on Lichess. A lower rating later changes nothing: after a break Lichess tests the player again, and the rating can drop.
- **The level and its range** are in `player-rating.md`, decision 4.
- **The owner's own range always wins.** Choosing a range or all ratings turns the automatic level off. It can be turned on again at any time, also by setting a rating.
- **A new level** switches at once when its ratings are stored already. Otherwise it stores the library again from the snapshot kept on this Mac, without a download and without asking. Ratings no longer used stay until the owner removes them (`player-rating.md`, "Puzzles not used now"). Quality limits stay as chosen; Standard is recommended. While an import runs, or when that snapshot is gone, the new level waits and Settings says so.
- **When it is checked:** when the app opens and every 15 minutes while it is open, or every 15 seconds while the library does not have the range yet. Only the local account's own Lichess rating counts, and only after a first solved puzzle.
- **The first library** is downloaded without a preview (`player-rating.md`, decision 6). A library that was chosen before the automatic level existed keeps its range until the owner turns it on.
- Puzzles with history stay (decision 7).
- **Places at a new level:** a place in Tactic patterns moves to the new range. Study this variation starts again, because it runs from the hardest puzzle down and the new puzzles are the hardest.

## Filter

- Both ends of a range are multiples of 50. The app shows 1400–1799 and stores 1400 to below 1800.
- **A whole library has no range**, so every feature uses all ratings (decision 9). Tactic patterns then has a package for each 200 points that holds at least 10 puzzles.
- Strict is rating deviation 80 or less, popularity 90 or more and at least 1,000 plays (owner decision, 2026-12-26).
- A first import the owner starts in Settings with no choice made downloads the snapshot, then waits for the choice; the next check gives it the level's range.
- Only the newest verified snapshot file is kept. A library imported before this feature has no file, so its first change downloads the snapshot again.
- The database size in the preview is an estimate: 560 bytes for each puzzle (560 measured on 772,192 puzzles on 2026-12-26), plus what the rest of the data uses now.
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
