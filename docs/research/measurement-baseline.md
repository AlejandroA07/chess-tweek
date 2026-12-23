# Measurement baseline

Platform upgrade Part 1.2 (`docs/specs/platform-upgrade.md`), measured on 2026-12-13 on `main` at `ffc29c1`. These are the numbers to beat. The plan's rule: no performance change is merged without a before-and-after number, and the baseline is rechecked at the end of each phase.

## Setup

- Machine: Apple M4, 10 cores, 16 GB, macOS 26.7.3. Java 25 (Homebrew), the packaged jar from `node scripts/verify.mjs`.
- Data: a copy of the owner's real database (2.8 GB), taken while the app was stopped and with no pending `-wal` file, in a scratch folder, so the measurements, which start Puzzles, never touch the owner's training history. The copy had its own Lichess login, made once by the owner.
- Browser: Chromium through the Playwright MCP, on `127.0.0.1`, so network transfer time is close to zero. Times below are what the app itself costs.

## Results

### Start

| Measure | Result |
|---|---|
| Launch to the first `200` on `/` | 2.08 s, 2.08 s, 1.96 s (3 runs) |
| Spring Boot "Started ... in" | 1.78 s, 1.83 s, 1.70 s |

The three launches ran back to back, so the operating system's file cache was warm. A first start after a reboot was not measured and may be slower.

The Openings Puzzles index rebuild (3–6 s) does **not** run on a normal start: `OpeningsPuzzleIndexRefresh` checks with one query and rebuilds only after a Puzzle import or a change to its rules, rating range, or catalogue. Phase 4's "Startup" item therefore matters only for those starts.

### First page load

| Measure | Result |
|---|---|
| JavaScript | one file, 718,663 bytes (702 KB), 201,000 bytes gzip-compressed |
| CSS | one file, 124,453 bytes, 23,096 compressed |
| Fonts | 14 `woff2` files, 246,444 bytes in total |
| Empty cache, logged out | DOM ready 130 ms, first paint 196 ms |
| Cached, logged in, Dashboard | first paint 56 ms, largest paint 72 ms, all 11 Dashboard requests answered by 30 ms |

Time to interactive has no standard browser measure. Here, the largest paint and the moment the page's data requests finish stand in for it.

The server sends every file uncompressed (no `Content-Encoding`, 718,663 bytes on the wire). Built files are cached for a year (`immutable`), so only the first visit after a new build pays for the 702 KB. Phase 4's target is under 200 KB of JavaScript on first load.

### Moving between pages

All 28 main pages were opened in turn without reloading the app. Every page finished its requests within 177 ms; all but the Explorer pages finished within 43 ms. The slowest were the Explorer (177 ms and 157 ms, both waiting on the Lichess explorer), Puzzles (43 ms, `categories`), and Openings (40 ms, `repertoires`).

### Slowest 20 API endpoints

Server time from the Tomcat access log (`%{ms}T`) over the session above (120 requests: login, opening every main page, and the idle check below), ranked per endpoint, with ids and keys in paths grouped. Heavier work was not run in this session (fetching games on Admin, PGN export, filling a repertoire, engine analysis, the Puzzle import), so this ranks a browsing session, not every endpoint the app has. The Puzzle start requests were timed in the browser (next section) and are not in this log.

| Endpoint | Slowest ms | Average ms | Calls |
|---|---:|---:|---:|
| GET `/api/lichess/callback` | 234 | 234 | 1 |
| GET `/api/games` | 163 | 16 | 22 |
| GET `/api/explorer/line` | 146 | 76 | 2 |
| GET `/api/explorer/masters` | 138 | 76 | 2 |
| GET `/api/lichess/session` | 138 | 58 | 3 |
| GET `/api/training/puzzles/categories` | 34 | 34 | 1 |
| GET `/api/admin/puzzle-corpus` | 33 | 14 | 4 |
| GET `/api/repertoires` | 32 | 20 | 2 |
| POST `/api/lichess/authorize` | 26 | 26 | 1 |
| GET `/api/training/own-puzzles` | 22 | 8 | 6 |
| GET `/api/dashboard/rating-context` | 20 | 9 | 3 |
| GET `/api/study/sources` | 19 | 13 | 2 |
| GET `/api/training/own-puzzles/new` | 16 | 9 | 2 |
| GET `/api/training/puzzles/ladders` | 15 | 10 | 2 |
| GET `/api/games/favorites` | 15 | 8 | 3 |
| GET `/api/training/openings-puzzles` | 14 | 7 | 5 |
| POST `/api/training/own-puzzles/repetition/{list}/sessions` | 13 | 13 | 1 |
| GET `/api/training/guided-game/start-games` | 13 | 13 | 1 |
| GET `/api/training/guided-game/games` | 13 | 13 | 1 |
| GET `/api/engine` | 13 | 13 | 1 |

Every endpoint above 34 ms was waiting on Lichess: the login itself, the Lichess explorer, or the session check. The `/api/games` maximum of 163 ms is that session check: it is the request made after the idle wait. Its other 21 calls averaged under 10 ms. The session check is visible directly. After 65 seconds without a request, the same `GET /api/games?limit=50` took **167 ms** (the app asked Lichess again, ADR 0004's 60-second reuse); right after, it took **6 ms**. Local data is already fast. The largest per-request cost is the Lichess check, which Phase 2 removes.

### Puzzle start

Time for `POST .../attempts` to return `201`, measured in the browser:

| Kind | Results (ms) |
|---|---|
| Random | 14, 6, 4, 3, 3 |
| Theme: Fork | 6, 3, 3, 3, 3 |
| Theme: Mate in 2 | 3, 3, 3 |
| Openings Puzzles, London System, Opening | 8, 3, 3 |
| Openings Puzzles, London System, Middlegame | 5, 2, 2 |
| Own Puzzles, New | not measured: the copy has no New Own Puzzles |

### Game analysis

From the stored analyses (`game_review_analysis_version`, `completed_at_ms - started_at_ms`), all with the benchmarked profile Stockfish 19, 2 threads, 256 MB hash, MultiPV 3:

| Kind | Games | Moves analysed (average) | Average time | Range |
|---|---:|---:|---:|---|
| Started by hand (2026-11-14 to 2026-12-10) | 8 | 27.0 | 72 s (2.7 s per move) | 33–103 s |
| Automatic (2026-12-11; one thread, low priority, gives way to the owner) | 78 | 28.6 | 157 s (5.5 s per move) | 6–336 s |
| All | 86 | 28.4 | 150 s (median 144 s, 90th percentile 266 s) | 6–336 s |

"Moves analysed" is the stored `move_count`. The automatic times include pauses while the owner used the engine. They do not include the 60-second rest between games.

### Database

| Measure | Result |
|---|---|
| File | 2,823,610,368 bytes (2.8 GB), 689,358 pages of 4 KB, no free pages, WAL journal mode |
| Puzzle Library (`training_puzzle` and its unique index) | 1,529 MB + 258 MB |
| `training_puzzle_current` | 425 MB |
| `training_puzzle_category_member` | 331 MB |
| `training_puzzle_current_import` | 88 MB |
| `training_puzzle_ladder_member` | 43 MB |
| Everything else (games, analyses, studies, repertoires, notes, smaller Puzzle indexes) | about 20 MB |

The Puzzle Library and its indexes are about 99% of the file.

## What this means for Phase 4

- **Frontend:** the 702 KB bundle and uncompressed responses are the clearest wins: code splitting toward the 200 KB target, plus response compression. On loopback the transfer is quick, so measure parse time and first paint, not only bytes.
- **Backend:** no local endpoint measured here is slow (34 ms at most, leaving out the Lichess waits). Indexes and caches should wait until data grows or a page measures slow. Paginating growing lists still matters for the future.
- **Lichess:** the 60-second session check adds about 160 ms to the first request after each idle minute and fails the app when Lichess is unreachable. Phase 2 removes it.
- **Analysis:** about 72 s per game by hand and 2.5 minutes in the background are the numbers the browser engine (Phase 4) has to be compared with.

## Recheck at Stage 13

Issue #157, part 6, measured on 2026-12-23 on `main` at `4a81a07`, with the same machine, method and browser as above. The data was a fresh copy of the owner's database, taken with the app stopped and an empty `-wal` file: 2,833,928,192 bytes, 6,193,530 Puzzles and 173 games. No code was changed. The app answers faster than at the baseline everywhere it waited on Lichess, and Puzzle starts are faster. Start time is the same within 0.1 s. A cached reload paints about 30 ms later than before, still under 100 ms, because the page now loads its code as several files, the trade made for a smaller first load.

| Measure | 2026-12-13 baseline | 2026-12-23 |
|---|---|---|
| Launch to the first `200` on `/` (warm file cache) | 1.96–2.08 s | 2.06–2.12 s; 2.36 s on the first run, which read a just-written copy |
| Spring Boot "Started ... in" | 1.70–1.83 s | 1.80–1.99 s (process running for about 2.05 s) |
| Dashboard first load, JavaScript | 1 file, 718,663 bytes, 201,000 compressed | 6 files, 416,725 bytes, 129,725 compressed: under the 200 KB target (decision 27), up from Phase 4's 102,595 by React Router (decision 33) |
| Dashboard reload, cached | first paint 56 ms, requests done by 30 ms | first paint 84–92 ms, 13 requests done by 43–54 ms |
| Pages opened in turn | 28 pages, all within 177 ms; the Explorer waited on Lichess | 60 pages, all within 49 ms; the Explorer's saved statistics answer locally |
| Slowest local endpoint | 34 ms (Puzzle categories) | 41 ms (a game review, 29–43 ms over 3 games opened twice) |
| First request after 65 idle seconds | 167 ms (the Lichess session check) | 18 ms: Phase 2 removed the check |
| Puzzle start (`POST .../attempts`) | 2–14 ms | 1–5 ms: random, Fork, Mate in 2, London System opening and middlegame, knight forks 1500–1700 |
| Database | 2.8 GB, Puzzle Library 99% | 2.8 GB, 691,877 pages; the same tables lead, with the same sizes |

All 320 requests in the session succeeded. The slowest were a game review (41 ms), the Puzzle Library status (33 ms), the Dashboard's rating context (28 ms) and the Puzzle categories (27 ms); every other request took at most 21 ms.

Game analysis was not rerun: the copy has one analysis since the baseline (29 moves in 110 s), against 150 s on average before. The browser engine of Phase 4 was set aside by the owner, so native Stockfish stays the only engine, and these times stand.

A true cold start, the first launch after a reboot with nothing in the file cache, could not be measured here. It is read from the line Spring Boot prints at every start, `Started ChessTweekApplication in ... seconds (process running for ...)`: the second number counts from Java's launch to ready. `./scripts/start.sh` builds before it starts, which warms the app's own files but not the database.

## How to measure again

1. Build: `node scripts/verify.mjs`.
2. With the app stopped, copy the database to a scratch folder `S`, given as an absolute path, with an owner-only `var` folder (the app refuses others): `mkdir -p S/var && chmod 700 S/var && sqlite3 var/chess-tweek.db ".backup 'S/var/chess-tweek.db'"`. The `.backup` command includes any changes still in the `-wal` file.
3. Start: wait for `http://127.0.0.1:8080/` to answer `200`, and read "Started ChessTweekApplication in" from the log. Run it from `S` so it makes its own login key: `cd S && java -jar <repo>/target/chess-tweek-0.1.0-SNAPSHOT.jar --chess-tweek.database.path=S/var/chess-tweek.db`. Repeat 3 times.
4. Request times: add `--server.tomcat.accesslog.enabled=true --server.tomcat.accesslog.directory=S/access --server.tomcat.accesslog.buffered=false "--server.tomcat.accesslog.pattern=%m %U %s %b %{ms}T"`, log in once, open each main page, then rank the log by its last column.
5. Page load and Puzzle start: in the browser, read `performance.getEntriesByType('navigation')`, `first-contentful-paint`, and the resource timings, and time `POST` requests to the `attempts` endpoints with `fetch`.
6. Analysis and database: query the copy read-only with `sqlite3 "file:S/var/chess-tweek.db?immutable=1"`. Use `game_review_analysis_version` for analysis times and `dbstat` for table sizes.
7. Bundle: list `frontend/dist/assets` with raw and `gzip -9` sizes.
8. Delete the whole of `S` when done. Its `var` folder holds a full copy of the owner's data and the copy's own Lichess login key.
