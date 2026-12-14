# Faster backend tests

Owner request, 2026-12-14. Follows `2026-12-14-gate-cleanup.md`.

## Where the time went

191 of the 762 backend tests, in 33 classes, start the whole application on a new SQLite file. Each start ran all 42 migrations, and the classes ran one at a time in one JVM. Measured on the owner's Mac: about 190 ms a start, of which about 70 ms were migrations; those 191 tests took 36 of the backend's 40 seconds.

## What changed

1. **A migrated template database.** `MigratedDatabase.at(path)` (test code) copies a database that already holds every migration to the test's path, and the application then skips the migrations. Flyway builds the template once per test JVM, with the application's SQLite settings (foreign keys, WAL, normal synchronization), and the write-ahead log is folded into the file before it is copied. A path that already has a database is left alone, so a restarted application keeps its data. A missing directory is created owner-only, and the copy is owner-only, as the application requires. The template holds only the migrations, so startup work (the Puzzle import runner, index refreshes, cleanups) still runs as on a first start.
2. **Two test JVMs at once** (`forkCount` 2 in `pom.xml`). Each JVM runs whole classes, and every test already uses its own temporary directory and database, and no fixed port.

`DatabaseFoundationTest` still starts on no database at all: it tests the first start's directory, permissions, migrations, and path checks.

## Proof

- `MigratedDatabaseTest` starts the application on a fresh path and on a copy, then compares every schema entry, every applied migration, and every row of every table. They match, apart from `training_openings_puzzle_index_state.built_at_ms`, the time of the startup index refresh, which differs between any two starts; that one column is named in the test, so any other difference fails it. It also checks that a copy is owner-only, that the application accepts it, and that an existing database is kept.
- The backend suite passed five times in a row with two JVMs, and the full gate passed twice.

## Measured on the owner's Mac

| Backend tests (`surefire:test`) | Seconds |
|---|---|
| Before: one JVM, migrations at every start | 40 |
| Template, one JVM | 35 |
| Two JVMs, no template | about 26 (three JVMs: 26; one per core, ten: 44) |
| Template and two JVMs | 24 (three or four JVMs: 24 to 25) |

More JVMs than two do not help here, and CI's 3-core macOS runner also runs the frontend checks at the same time.
