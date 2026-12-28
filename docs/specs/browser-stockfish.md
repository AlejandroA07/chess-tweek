# Stockfish in the browser

Owner decision of 2026-12-26 for issue #226: the built-in Stockfish is a **fallback**. It works only when the Mac's own Stockfish is missing or not working. This replaces decision 6 of `docs/specs/platform-upgrade.md`, which gave the browser's engine all interactive features.

## Rules

1. The Mac's Stockfish is always preferred. While it works, the built-in one is never started.
2. When the Mac's Stockfish is not found, cannot be started, or does not answer as Stockfish, an open page of the app does the task instead. This covers every engine feature: Play Stockfish, Practice positions, playthroughs, repertoire training, studies and game analysis. With no page open, the feature says that Stockfish is unavailable, as before.
3. The built-in engine needs no setup. It measures its own speed the first time it is used, in about a second, and keeps that profile apart from the Mac's benchmark.
4. Settings shows the state of the Mac's Stockfish and says when the built-in one stands in. **Test Engine** always tests the Mac's.
5. A review records which engine made it. One made by the built-in engine says so, and can be made again once the Mac's Stockfish works. A review by the Mac's Stockfish is never replaced.

## Values chosen while building

The owner can change these.

- **The engine.** Stockfish 19 Lite, single-threaded (`frontend/public/engine/README.md`). It is 1.9 MB against 94 MB for the full one, weaker than the Mac's, and still far stronger than any person. It uses one thread and 64 MB of memory for its table.
- **After a failure (2).** A Stockfish that was found but failed is left alone for five minutes, so each move does not wait for it again. Test Engine tries it at once.
- **During a task.** A Stockfish that stops in the middle of a task fails that task; it is not finished by the other engine, so one engine makes each result.
- **Low ratings.** Below 1320, Play Stockfish was measured with the Mac's Stockfish 19. The built-in one uses the same settings, so its strength there is close but not measured.
- **Puzzles after a new review (5).** Puzzles from the first review stay, and the new review adds the ones it finds.

## How it works

The server treats the page as an engine process. The page asks for commands with a request that waits up to ten seconds, passes them to the engine in a worker, and sends its lines back. One page serves at a time: one tab per browser, and the newest page if two browsers are open. Closing the page ends its task within seconds.

The page's requests need the same access as every other one. What the engine prints is checked as plain text of limited length and is trusted no more than the Mac's engine: only legal moves are used. The security policy allows WebAssembly only in the engine's own worker.
