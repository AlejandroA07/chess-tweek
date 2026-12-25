# Backup and restore

Owner decisions of 2026-12-22 for issue #157 (Stage 13, part 1): a simple local backup of the owner's data and a guarded restore.

## What a backup holds

- Everything the owner made or earned: games, analyses, Own Puzzles, repertoires, notes, studies, Practice positions games, bot games and their results, the profile, and all training history and progress.
- Not the Lichess Puzzle corpus or the indexes rebuilt from it. The corpus can be downloaded again in Settings at any time, so a backup stays small (about 20 MB, against 2.6 GB for the whole database).
- The corpus Puzzles the owner's history points at are kept, with their ratings and Themes, so attempts, sessions, lists and package places keep their Puzzle after a restore. The built-in Puzzles are kept too.
- Never the Lichess token or any key: those live outside the database (ADR 0004).

A backup is a complete SQLite database with the same schema as the live one. Tables:

| Kind | Tables | In the backup |
|---|---|---|
| Corpus | `training_puzzle`, `training_puzzle_current`, `training_puzzle_category_member` | Only the Puzzles the owner's rows reference, plus the built-in Puzzles. A kept Puzzle's current observation loses its import, so the next corpus download takes it over. |
| Corpus bookkeeping | `training_puzzle_corpus_import`, `training_puzzle_corpus_issue` | Empty: after a restore Settings shows no corpus. |
| Rebuilt indexes | pattern, variation, Openings Puzzles and pattern-family members, counts, fingerprints and packages | Empty: rebuilt at the first start after a restore and after every corpus download. |
| Everything else | all other tables, including `flyway_schema_history` | Copied whole. |

The Puzzle references are the columns listed in `BackupContents`; a test fails when a new column whose name ends in `puzzle_id` is not classified there.

## Making a backup

- Only when the owner presses **Back up now** in Settings, and as the safety backup before a restore. Nothing runs on its own (ADR 0007).
- Backups are kept in `var/backups`, owner-only, one file each, named with their UTC time. A safety backup's name ends in `-before-restore`.
- The newest three backups are kept, safety backups included. The oldest is removed only after a new backup is complete. The backup a restore is applying is never removed by that restore.
- A backup reads one consistent moment of the database while the app keeps working. It is written to a partial file, checked (integrity and foreign keys), and only then given its final name, so a failed backup leaves nothing behind.

## Restoring

- The owner picks a backup in Settings and confirms. Nothing changes until Chess Tweek next starts; until then the restore can be cancelled.
- At that start, before anything opens the database: the backup is checked (integrity, foreign keys, and a schema no newer than this version of the app), a safety backup of the current database is made, and the checked copy replaces the database in one atomic file rename. An older backup is then migrated forward as usual.
- If any step fails, the current database stays as it was and in use. Settings reports the result of the last restore, success or failure, and which safety backup was made.
- After a restore the Lichess Puzzle corpus is empty apart from the kept Puzzles: Settings says to download it again, which restores every Puzzle page. Progress and history are matched to the downloaded Puzzles by their Lichess IDs.
