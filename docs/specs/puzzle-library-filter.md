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

## Filter

- Both ends of a range are multiples of 100. The app shows 1400–1799 and stores 1400 to below 1800.
- **A whole library has no range**, so each feature keeps the range it had: Tactic patterns 1500–2299, Openings Puzzles 1600–1999, Study this variation 1800–2199. Nothing changes until the owner chooses a range.
- The features still require Standard quality themselves, whatever the library keeps.
- Strict is provisionally rating deviation 80 or less, popularity 90 or more and at least 1,000 plays, until the owner has seen the counts.
- With no choice made yet, the first import downloads the snapshot, then waits, so the preview comes before anything is stored.
- Only the newest verified snapshot file is kept. A library imported before this feature has no file, so its first change downloads the snapshot again.
- The database size in the preview is an estimate: 440 bytes for each puzzle, plus what the rest of the data uses now.
- A place in a package is reset when its rating band or range changes. Other places stay, and their "puzzle X of Y" is counted again.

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
