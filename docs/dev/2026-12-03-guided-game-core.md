# Guided Game: engine play and service (Stage 10B Part 3a)

Scope: `docs/planning/12-thinking-practice.md`, Mode 3. Owner decisions of 2026-12-03 are recorded under Stage 10B in `docs/planning/03-delivery-plan.md` (PR #104). This part has no page; Part 3b adds it.

## What a game is

An untimed game from the standard starting position against local Stockfish, which plays at a rating the owner picks: 1320 to 3190, 1500 by default. The owner plays White or Black. Before each owner move the page asks the routine (Read, Choose, Test, Verify). The server holds the game from the start, so every judgement in it is one the server made itself, never one the browser sent.

## The order of play

| Phase | What happens | Next |
|---|---|---|
| `owner_to_move` | The owner commits all four answers (text or Not sure), the help level, and a move. A game move cannot be Not sure. | `review` |
| `review` | The move has been judged with the playthrough's quick judgement: its label, mate event, loss, Stockfish's better line, and its line after the move. | **Keep** → `engine_to_move` (or `finished`). **Retry** → `owner_to_move` at the same position. |
| `engine_to_move` | Stockfish plays one move at the game's rating. | `owner_to_move` (or `finished`) |
| `finished` | Checkmate, stalemate, insufficient material, threefold repetition, the fifty-move rule, the 600-ply move limit (scored as a draw), or **Stop**. | none |

- **Stale or repeated requests:** every change names the ply it expects and the phase it starts from. A stale, repeated, or late request is refused with `guided_game_stale`, so a reply is never played twice and a move is never kept twice.
- **Retries:** a retried move stays recorded with its answers and review. A kept move lists the retried attempts before it, and the game's summary counts them, so a game with retries is never presented as untouched.
- **Nothing is revealed early:** the review appears only after the move is committed. Earlier moves keep their reviews. While the owner reasons again after a Retry, the retried attempt is returned with its move and answers but without its review, which would name the better move. The review returns once the next move is committed.
- **Engine failures:** if the engine is missing, busy (for example during a game analysis), or fails, or the profile is missing or outdated, the request fails with an engine error and changes nothing. The owner's draft stays in the page, and the same request can be repeated.

## Engine

- `gamereview.EnginePlayer` is a new public interface. Its implementation, `StockfishEnginePlayerService`, reaches Stockfish through the shared single-engine access. It uses the benchmarked profile's threads and hash, MultiPV 1, `UCI_LimitStrength` with `UCI_Elo`, and the quick node budget. A move Stockfish returns is played only if it is legal.
- Judging uses the existing `MoveJudge` at full strength, as the playthrough does. Each line keeps only its legal prefix, at most 8 moves.
- The installed Stockfish 19 reports the limited-strength range as 1320–3190. `GuidedGames` repeats the range, and a test keeps the two equal.

## Saving

- A game is discarded by default: starting a new game deletes the account's unsaved games, the page deletes an unsaved game when it is left (Part 3b), and `GuidedGameStartupCleanup` deletes any unsaved game left behind when the application starts.
- **Save** keeps a game, with an optional title of up to 120 characters. An account keeps at most 200 saved games.
- A saved game is listed newest first, with its plies, phase, result, the inaccuracies, mistakes, and blunders among kept moves, and its retries. It can be continued, stopped, or deleted.
- Guided Games are not catalog games: they count in no statistics and create no Own Puzzles.

## API

Every endpoint requires the connected account, and every write requires the same local origin. All are under `/api/training/guided-game`.

| Method and path | Purpose |
|---|---|
| `GET /games` | The rating range and default, and the saved games |
| `POST /games` | Start: `{"side": "white" \| "black", "rating": 1500}` |
| `GET /games/{id}` | The game: moves with SAN, attempts with answers and reviews, the retried attempts at the current ply, and the move under review |
| `POST /games/{id}/moves/{ply}` | Commit: `{"helpLevel": ..., "answers": {...}, "move": "e2e4"}`; the move is judged before it is recorded |
| `POST /games/{id}/moves/{ply}/keep` | Keep the move under review |
| `POST /games/{id}/moves/{ply}/retry` | Retry from the same position |
| `POST /games/{id}/replies/{ply}` | Stockfish's move at the game's rating |
| `POST /games/{id}/stop` | End an unfinished game |
| `POST /games/{id}/save` | Save, with an optional `{"title": ...}` |
| `DELETE /games/{id}` | Delete |

- **New error codes:**
  - `guided_game_not_found`, `guided_game_stale`, and `too_many_guided_games`;
  - the engine errors `engine_profile_missing`, `engine_profile_outdated`, `engine_busy`, `engine_unavailable`, and `engine_failed`. They use the same values as the playthrough's errors.
- **Reused error codes:** `illegal_training_move` and `invalid_training_request`.

## Decisions after review (2026-12-03, owner delegated)

- **The rating range is fixed at 1320–3190**, the range the installed Stockfish 19 reports for its limited-strength mode. It is not read from the engine at run time. The benchmark profile already ties the engine to one Stockfish version, and a newer version fails with `engine_profile_outdated` until it is benchmarked again.
- **Threefold repetition and the fifty-move rule end the game automatically.** Against a training engine, claiming a draw adds a step without teaching anything.
- **Saved games keep an optional title**, and the list shows the labels of kept moves. These describe one saved game; they feed no game or My games statistics.

## Storage

Migration `V30__training_guided_game.sql` adds four tables:

- `training_guided_game`: side, rating, saved flag and title, phase, result, and ending;
- `training_guided_game_move`: the played moves;
- `training_guided_game_attempt`: every committed owner move with its review and state (pending, kept, or retried);
- `training_guided_game_answer`: each attempt's answers.

## Tests

- `GuidedGamePersistenceTest` (real database) covers:
  - a game through review, Keep, and Stockfish's reply, kept across a restart;
  - stale and repeated commits, keeps, and replies;
  - Retry, its record, and its review hidden while the owner reasons again;
  - foreign, illegal, misshapen, and Not-sure moves, and invalid reviews;
  - checkmate by Black, and Stop;
  - discarding (on a new game and at startup, across a restart), saving, listing, continuing, and deleting;
  - untouched catalog, analysis, playthrough, Puzzle, Own Puzzle, Guided Reasoning, and Puzzle Loop tables.
- `GuidedGameControllerTest` runs the real service and database with a scripted engine. It covers:
  - every endpoint;
  - legal-prefix trimming of a review line;
  - a repeated reply refused without asking the engine again;
  - engine failures that leave the game unchanged;
  - another account's game refused at every endpoint (read, commit, keep, retry, reply, stop, save, delete, and the list) before the engine is asked;
  - cross-origin, disconnected, and malformed requests refused before the engine is asked;
  - every engine status but ready mapped to an engine failure by name;
  - the rating range kept equal to the engine player's.
- `StockfishEnginePlayerServiceTest` covers:
  - the limited-strength commands and the quick budget;
  - an illegal or missing engine move refused;
  - a missing or outdated profile, an out-of-range rating, and a missing engine.
