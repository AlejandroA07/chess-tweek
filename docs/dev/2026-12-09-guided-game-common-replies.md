# Guided Game: the most played replies (Stage 10B Part 3d)

Builds on the rework (`2026-12-04-guided-game-rework.md`). Scope: the owner decisions of 2026-12-09 under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`. No dependency was added.

## Why

The owner is rated 1500 on Lichess, and their first milestone is 1900. They want to practise against the moves players at that level actually make, not only Stockfish. They want to see what those players play, and to get Stockfish's verdict on every move as it is played. They also want to go back to any move, and the game should still start from their first mistake.

## Decisions taken in the session

- **Rating groups:** the Lichess explorer groups ratings in fixed bands, so "1500 to 1900" is the 1400, 1600, and 1800 groups, which cover 1400–1999.
- **No games left:** where no games at that level reached a position, Stockfish plays at the game's rating.
- **Feedback:** every move is judged without stopping the game.
- **Going back:** moves can be taken back during the game as well as before it starts.
- **Time control:** Rapid games, the time control of the owner's 1500. This was the assistant's default; the owner can change it.

## The opponent (backend)

- **Migration V35:**
  - `training_guided_game` gains `opponent` (`stockfish` or `common_replies`), `reply_rank_from`, and `reply_rank_to`. Ranks run from 1 to 12, the first never after the last, and exist only for `common_replies`.
  - `training_guided_game_move` gains `reply_rank`, `reply_listed`, and `reply_games`: how a common reply was chosen. They are set for opponent moves only, and all three together.
  - A game waiting on Keep or Retry goes back to `owner_to_move`, with its pending attempt marked `retried`. Every existing game plays Stockfish.
- **`GuidedGames.Opponent`:** Stockfish, or `commonReplies(from, to)`. A fixed rank is the same rank twice. `GuidedGames.start` takes it; the old signature means Stockfish. `ReplyChoice` (rank, listed, games) is stored with each common reply, and `reply` refuses one in a game against Stockfish.
- **`GuidedGamePlay.reply`:** takes the owner's Lichess token, which the controller passes through `useAccessToken`. In a common-replies game it asks `OpeningExplorer.lichess` for the position, with `COMMON_REPLY_SPEEDS` (Rapid) and `COMMON_REPLY_RATINGS` (1400, 1600, 1800). The explorer's cache and its single paced upstream request apply.
  - It keeps the listed moves that are legal and were played at least once, sorts them by games played, and plays the fixed rank or a random rank of the range. A rank past the replies played falls back to the least played of them.
  - With none left, it asks Stockfish at the game's rating.
  - A Lichess pause is `503 lichess_rate_limited`; any other Lichess failure is `503 lichess_unavailable`. The game is unchanged and can be asked again.
- **`GuidedGamePlay.EngineFailure`** is renamed `Failure`, because it now covers Lichess too.

## Every move judged, and take-backs (backend)

- **`propose`** keeps every committed move at once with its review, and the game goes to the opponent or ends. `keep`, `retry`, `Phase.REVIEW`, and `AttemptState.PENDING` are removed, with their endpoints.
- **The commit response** carried the Game Review's finding for the coach card in the first version. The coach card was then removed (see below), and the finding with it.
- **`takeBack(account, game, ply)`** works on an owner move of the game itself, not one played before it began (`400` otherwise), still in the game (`409 guided_game_stale` otherwise):
  - its kept attempt becomes `retried`;
  - later moves, attempts, and answers are deleted;
  - the game is the owner's to move, unfinished again even if it had ended or been stopped.

  The change runs only if the game is still in the phase and ply that were read, so a take-back that crosses the opponent's reply changes nothing. Endpoint: `POST /api/training/guided-game/games/{id}/moves/{ply}/take-back`.
- **Start:** `POST /games` accepts `opponent: {kind: "stockfish"}` or `{kind: "common_replies", from, to}`. Without it, Stockfish plays; a misshapen one is `400`. Games and saved summaries return `opponent`, and each move returns `reply`.

## The page (interface), first version

This section records the first version of the page. The follow-up sections below replace it: the start screen, the opponent choice, and the turn panel are gone.

- **The start screen:**
  - "Your opponent" offers the most played replies at 1400–1999 (the default) or Stockfish.
  - "Which reply" offers "Always the same rank" or "At random between", with selects from 1st to 12th. A first rank after the last disables Start.
  - The rating field becomes the Stockfish rating "where no games are left".
- **During the game:**
  - Beside the board, under "Your move", the "Your last move" panel gives Stockfish's verdict with the better move, its line, Stockfish's answer, "Take back", and, in the first version, the coach card.
  - The panel is hidden while the owner moves again where a move was taken back, because it names the better move.
  - The opponent's turn says whether it is looking up the most played replies or Stockfish is thinking, and offers "Ask again" after a failure.
- **"What players at 1400–1999 played":** it reads `/api/explorer/lichess` with the same speeds and ratings, for the position before the owner's last move and before the opponent's last reply, and marks the move played. The position the owner is about to move in is never shown.
- **The record:** it names how each common reply was chosen, or that Stockfish played because no games were left, and offers "Take back" on every owner move.

## One screen (follow-up requests the same day)

The owner asked for no screen in between, then for less on the screen.

- **The board** opens in the standard starting position, ready to play.
  - "Starting position" begins again; an unsaved game is discarded.
  - "Flip board" gives the owner the other side. Before a game it changes the side to start with, and in Auto the game then begins with the opponent's reply. During a game it calls `POST /games/{id}/side/{ply}` (`GuidedGames.switchSide`), which hands the owner's side to the opponent from the current position; earlier moves keep who played them.
  - The first move made on the board starts the game: `POST /games`, then that move.
- **Removed:** the choice of start, opponent, and side; the turn panel; and the "Before you move" checklist. Every move is committed with all four routine steps unticked, so the server's answer format is unchanged. Guided Game no longer waits for the routine catalog.
- **The opponent** always plays the most played replies, with Stockfish where none are left.
  - The reply request now carries the current choices (`{opponent, rating}`), which `GuidedGames.setOpponent` keeps for the rest of the game, so they can change mid-game.
  - **Manual** sends `{move}` instead (`GuidedGames.chooseReply`), and the move is stored with `reply_manual = 1` (migration V36). The record calls it "your choice".
- **The box beside the board** is as tall as the board column and scrolls inside. It holds the verdict on the last move (with the most played moves before it), "Your opponent's replies" with the Manual toggle and the Lichess list, and the game record. The list shows on the opponent's turn only, and on the owner's turn the list the last reply came from. The replies panel comes first on the opponent's turn.
- **The owner's games** are under the board as a grid of three to a row. A chosen one opens on the same board at the first mistake, stepped with the board's buttons and the arrow keys.

## Exact positions, no coach card, and board buttons (follow-up)

- **"No players at 1400–1999 reached this position" after a common move, such as 4. e3.** The page rebuilt the position before a move with `playUci`, a helper written only for drawing engine lines, which drops castling rights, the en passant square, and the move counters. Lichess counts castling rights as part of a position, so it was asked about the same pieces with nobody able to castle, which almost never occurs at move 4. The lines were also numbered from move 1 ("1. e3"). The server now sends each move's exact position (`fen` on every move, from the replayed game), and the page uses it for the lists and the move numbers. The opponent's replies were never affected, because the server always looked them up with its own exact positions. `GuidedGame.test.tsx` checks the positions sent to Lichess.
- **No coach card** (Why?, the threat, what to train): removed from Guided Game at the owner's request. The finding is no longer computed into the response (`GuidedGamePlay.Played` has no finding, `finding` is gone from the game response), and the page no longer imports the coach card.
- **Take-backs and Auto:** the page asks for the opponent's reply once per move number and side. A take-back brings the same move number and side round again, so it clears that memory; otherwise the opponent never replied after a move was played again (found in review, with a test).
- **Board buttons:** `InteractiveChessBoard` takes `actions`, the page's own buttons beside the step buttons in place of Draw arrow; right-drag still draws arrows. Guided Game puts Starting position and Flip board there, and "Let your opponent move" when the opponent moves first in Auto.
- **No old code left:**
  - Stockfish is no longer an opponent to start a game against: the API refuses `{"kind": "stockfish"}`, and a game without a named opponent plays the most played reply. The Stockfish kind remains only to read games saved before this change.
  - The `GuidedGames.start` shortcut that started Stockfish games is gone, as is the unused four-argument `GuidedGamePlay.reply`.
  - The database checks from V30 still allow the phase `review` and the attempt state `pending`, because SQLite cannot change a check without rebuilding the tables. V35 moves every such row away and no code writes them.
  - The checklist itself is gone, but each move is still stored with its four routine answers marked not ticked (help level `cues`). The answer format is shared with the Thinking Practice storage, so changing it would need a migration of its own.
  - Styles left from the earlier screens (`lineChoice`, `positionHeader`, `boardTools`) are gone, and `labelWord` is private to the text helpers.

## Tests

- **Backend:**
  - `GuidedGameCommonRepliesMigrationTest`: the migration of a game under review, and the new constraints.
  - `GuidedGamePersistenceTest`: moves kept at once, take-backs (invalid, stale, foreign, after checkmate), common replies stored and read after a restart, and a choice refused in a Stockfish game.
  - `GuidedGamePlayTest`: random ranks within a range, the fallback past the replies played, and the legal and played filtering and order.
  - `GuidedGameControllerTest`: the chosen rank, the token, speeds, and ratings sent to Lichess, Lichess failures, the Stockfish fallback, take-back endpoints, and denied paths (foreign, cross-origin, disconnected, misshapen opponents).
- **Frontend:** `GuidedGame.test.tsx`:
  - the opponent choice and its range check;
  - the request bodies;
  - the verdict at once without Keep;
  - no coach card;
  - Lichess asked about the exact positions the server sent;
  - take-backs from the panel and the record;
  - the Lichess pause and Ask again;
  - the most played table with the played move marked.
- **Browser check:** the setup and play screens were checked in a browser against the development server, with the API answered by sample data.
