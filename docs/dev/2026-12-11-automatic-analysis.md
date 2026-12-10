# Automatic analysis of Chess.com games

Owner request, 2026-12-11. The owner wanted a switch that analyses every Chess.com game without starting each analysis by hand, and asked that it:
- go slowly, one game at a time, so the Mac does not overheat or slow down;
- analyse only the owner's moves;
- rest 60 seconds between games;
- use one Stockfish thread;
- be off whenever the app starts, never switching itself on.

## What the owner sees

Admin has an "Automatic analysis" section (eyebrow "Analysis") between the Chess.com account and the Engine. It shows:
- one status line, for example "On: analyzing Chess.com game 123456789, move 24 of 41.", "On: resting between games until 10:01.", "On: waiting while you use the engine, until about 10:03.", "Finished.", or why it stopped;
- the progress, "12 of 340 Chess.com games have your moves analyzed.";
- Turn On or Turn Off.

While the run is on, the page reads the status every 3 seconds (`AUTOMATIC_POLL_MS`). It stops reading once the run is off. Turn On is disabled when every eligible game is already analyzed.

## How it runs

`gamereview.AutomaticAnalysis` is the public interface. `AutomaticAnalysisRunner` (in `internal.engine`) implements it with one loop on a virtual thread:
1. **Wait while needed.** It waits until the owner has left the engine alone for 3 minutes (`OWNER_QUIET`) and the previous game's 60-second rest (`REST`) is over. The status says which of the two it is waiting for.
2. **Pick the next game.** It takes the newest Chess.com game that can be analyzed and has no stored analysis of the owner's moves (`AutomaticAnalysisQueue`, newest `played_at_ms` first). Games skipped in this run are left out.
3. **Analyse it.** It starts the game with `StockfishGameAnalysisService.startAutomatic`, then reads the job every second until it ends.
4. **Decide what comes next:**
   - **completed:** rest, then go on;
   - **canceled:** the game gave way to the owner; it is tried again later;
   - **Stockfish failed on this game:** the game is skipped for the rest of the run. Three failures in a row turn the run off (`FAILURES_TO_HALT`);
   - **the engine was busy, or another analysis was running:** rest and try again;
   - **a problem that would stop every game** (Stockfish missing, no benchmark profile, a different Stockfish than the benchmarked one, a storage failure): the run turns itself off with the problem shown;
   - **no games left:** the run finishes and turns itself off.

The run's on/off state lives only in memory. No setting is stored, so the run is off after every start of the app. On shutdown, `@PreDestroy` asks a game in progress to stop. Only one account's run can be on at a time; another account's start is refused with `automatic_analysis_busy`.

## Keeping the Mac cool

- **One thread.** An automatic job sends `setoption name Threads value 1`. The benchmark profile's node budgets are unchanged. They fix how many positions each search examines, so with one thread a search takes longer but is at least as thorough. For that reason a version still references the measured profile, and no migration was needed.
- **Lower priority.** The engine for background work starts through `/usr/bin/nice -n 10`, still without a shell (`NativeEngineProcessLauncher.backgroundCommand`). Without `nice`, it starts at normal priority.
- **Rests.** 60 seconds between games, and no game while the owner is using the engine.

## The owner comes first

- **Engine access.** `StockfishEngineAccess` still runs one engine operation at a time. `withReadyEngineInBackground` takes the engine only when it is free, and registers how to ask the work to yield. When an owner operation (`withReadyEngine`: Guided Game, playthroughs, the repertoire trainer, a health check, a benchmark, an owner-started analysis) finds the engine held by background work, it asks that work to yield and sends the engine `stop`, which ends the search in progress at once (`UciConnection.send` is synchronized for this). It then waits up to 20 seconds (`YIELD_WAIT`) for the engine; the analysis notices before its next search. Background work publishes how to yield before it takes the engine, so an owner operation that arrives at that moment still asks it to yield. Any other contention is reported as busy, as before. Owner operations record when they last ran (`lastOwnerUse`), and the runner uses this to stay away.
- **Analysis service.** `StockfishGameAnalysisService` keeps the automatic job in its own slot, so the owner's `GET /api/analysis` and Cancel never see it:
  - an automatic job starts only when no other analysis is running;
  - an owner-started analysis does not wait for a running automatic job: it asks the job to yield, and starts at once;
  - a yielded job ends canceled and stores nothing.
- **Completed analyses.** These go through the same completion listeners as an owner's, so Own Puzzles are created from them as usual.

## API

All three endpoints need the sealed Lichess session. The two POST endpoints also need the same-origin check.

| Method and path | Result |
|---|---|
| `GET /api/analysis/automatic` | The status: `state` (`off`, `analyzing`, `waiting`, `finished`, `halted`), `eligible`, `analyzed`, `skipped`, `currentGameId`, `pass`, `judged`, `total`, `waitReason` (`rest`, `owner_using_engine`), `resumesAt`, `problem`. |
| `POST /api/analysis/automatic/start` | Turns the run on and returns the status; `409 automatic_analysis_busy` when another account's run is on. |
| `POST /api/analysis/automatic/stop` | Turns the run off, canceling a game in progress, and returns the status. |

A database failure while reading the status is a `503 analysis_unavailable`. The page validates every field before using it (`parseAutomaticStatus`).

## Tests

- `AutomaticAnalysisRunnerTest` runs whole runs on a clock that moves forward when the runner sleeps. It covers:
  - off until turned on;
  - newest first, one at a time, with the rest between games;
  - the 3-minute wait after the owner's engine use;
  - a game that yielded is retried, a failing game is skipped, and three failures in a row halt;
  - problems that halt at once, including a storage failure;
  - a busy slot is waited out;
  - stopping cancels the game in progress;
  - another account can neither start nor stop the run.
- `StockfishEngineAccessTest` covers:
  - background work runs on the low-priority launch;
  - the owner takes the engine from work that yields;
  - background work never takes an engine in use, while two owner operations still find each other busy;
  - the `nice` command.
- `StockfishGameAnalysisServiceTest` covers:
  - an automatic job uses one thread with the profile's node budgets and stores an owner version;
  - an owner analysis makes it yield and store nothing;
  - it starts only when nothing else runs;
  - only its own account can cancel it.
- `AutomaticAnalysisQueuePersistenceTest` checks, on the real database, that the queue holds only the account's eligible Chess.com games without the owner's moves analyzed, newest first, with the counts and refused inputs.
- `AutomaticAnalysisControllerTest` covers the API: the status fields, start and stop, the busy conflict, cross-origin and session denials before anything runs, and the safe database error.
- `AdminAutomaticAnalysis.test.tsx` covers the section: off by default, turning on and off, following a game, no reading once off, the halted and waiting texts, the busy message, a lost session, Retry, and refusing malformed status.

## Review fixes (before the pull request)

A standards review, a spec review, and a security review ran over the branch. The security review found nothing exploitable. These changes followed:
- **Yield race.** Background work published its yield only after taking the engine, so an owner operation arriving in between was told the engine was busy. It is now published first.
- **A long search.** A yield was noticed only between searches, so a search on a loaded Mac could outlast the 20-second wait. The engine is now sent `stop`.
- **Another run's job.** After Turn Off and a quick Turn On, the old loop could cancel the new run's job, because jobs were canceled by account. The loop now only waits for the job it started (same game and start time), stops waiting when its run is stopped, and never cancels; stopping does that. A job it no longer sees is tried again, not skipped.
- **`currentSource`** was dropped from the status: every automatic game is a Chess.com game.

Left as they are: the session-denial helpers copied from `GameAnalysisController` (the shared `TrainingRequests` helper returns training error codes), and the 3-minute wait after any owner engine use, including an Admin engine test.
