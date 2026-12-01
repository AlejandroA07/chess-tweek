# Playthrough with Stockfish, part 5a: judging a move and the other side's reply

Stage 10 Part 5a is the backend of the interactive playthrough (`docs/planning/03-delivery-plan.md`, Stage 10, "Decisions (owner, 2026-11-27)" and "Decisions (owner, 2026-12-01)"). The board, the evaluation bar, and branches come in Part 5b. No dependency was added.

## Judging a move (`gamereview.MoveJudge`)

- One engine session runs two fixed-node searches: the position before the owner's move and the position after it. The settings are the ones a game analysis uses, from the benchmarked profile: threads, hash, MultiPV, and WDL.
- `MoveRules.judge` labels the move exactly as in a game analysis: inaccuracy, mistake, or blunder by the drop in expected score, and a blunder for a missed or allowed forced mate. The engine's best move is never a loss.
- A move that ends the game (checkmate or stalemate) is judged on the board, so only one search runs.
- **Depth (owner decision, 2026-12-01):**
  - `quick` is the default. Each search uses the profile's quick budget (about 0.75 seconds), so a move takes about 1.5 seconds. There is no deep pass.
  - `deep` uses the deep budget for both searches (about 3 seconds each). These are the searches the Game Review's deep pass judges a move with, so a deep label matches the review's.
- The result holds the label, the loss in percentage points, the mate event, White's expected score before and after (0 to 2000, from Stockfish's win, draw, and loss chances, as the Game Review's evaluation bar uses it), the scores before and after from White's side, Stockfish's line from before the move (starting with the better move), and its line after the move (starting with its answer). Lines are at most 8 moves.
- The engine is shared with game analysis. While an analysis runs, the answer is `engine_busy`.

`PositionAnalysis.bestLine` now also takes a depth. The study page's engine line still uses the deep budget.

## The other side's reply

- While the line is in theory, the other side plays the most played Lichess Masters move, by the main-line rule: at least two Masters games (`StudyMainLine.MIN_GAMES`).
- With no such move, the line has left theory, and Stockfish's best move replies: the first move of its line after the owner's move. The client then sends `theory: false`, and Lichess is not asked again.
- If Lichess cannot answer (rate limit, outage), Stockfish replies, the line stays in theory, and `lichessFailed` is true, so the interface can say so and the next move asks again.

## How the game stands after the reply

- Each reply carries its `ending` (`none`, `checkmate`, or `stalemate`) and an `evaluation` of the position after it: White's expected score and the score from White's side, both scores null once the game ended.
- Stockfish's reply is the first move of the line it scored, so that score is used as it is.
- A Masters reply is searched once more at the chosen depth (`PositionAnalysis.bestLine`, which now also returns White's expected score). If that search cannot run, for example while a game analysis holds the engine, the evaluation is null and the board keeps the last one it had.

## Endpoints

- `POST /api/study/playthrough/move` with `{fen, move, depth, theory}`:
  - `move` is UCI; castling may be the king taking its rook.
  - `depth` is `quick` (the default) or `deep`; `theory` defaults to true.
  - It returns the move (UCI, SAN, FEN), the judgement (lines with SAN and FEN), the reply (UCI, SAN, FEN, `masters` or `stockfish`, and the Masters game count), `theory`, and `lichessFailed`. The reply is null when the move ended the game.
- `POST /api/study/playthrough/reply` with `{fen, depth, theory}` returns only the other side's move, for a playthrough that starts with the other side to move.
- Errors: `invalid_playthrough_request` (400), `not_connected` (401), `engine_profile_missing` and `engine_profile_outdated` (409), and `engine_busy`, `engine_unavailable`, `engine_failed`, and `session_unavailable` (503).

## Tests

- `StockfishMoveJudgeServiceTest`, with a fake Stockfish process:
  - two quick searches with the game-analysis settings and a mistake from the drop in expected score, with scores from White's side;
  - the deep budget, and the best move never a loss;
  - a checkmating move judged on the board with one search;
  - a missed mate as a blunder;
  - a missing or outdated profile and a failed first or second search;
  - a missing engine;
  - an illegal move rejected before the engine starts.
- `PlaythroughControllerTest`:
  - the Masters reply in theory;
  - Stockfish after theory, with no Lichess request once `theory` is false;
  - Stockfish inside theory when Lichess fails;
  - no reply after checkmate;
  - each engine problem and an illegal engine line;
  - the reply endpoint from Masters, from Stockfish at either depth, and after a Lichess failure;
  - same-origin checks, validation before the session, and a disconnected session.
- `StockfishPositionAnalysisServiceTest`: the quick depth uses the quick budget.

## Security checklist

- **Authorization:** both endpoints need a connected session. Nothing is stored.
- **Request forgery:** both are same-origin POSTs.
- **Input:** the FEN is parsed into a legal position and the move is replayed on the server before the session is checked. Depth comes from an allowlist, and a finished position is rejected for a reply. Engine lines are untrusted: only their legal prefix is returned, and a line with no legal first move is `engine_failed`. The FEN sent to Stockfish comes from a parsed position, so it holds no line breaks.
- **Outbound requests:** only the existing cached Lichess Masters explorer, with the token kept on the server.
- **Not applicable:** uploads, redirects, new secrets, new dependencies, and CI changes.

## Not checked live

The endpoints have no interface until Part 5b, so they have not been used in the running app.
