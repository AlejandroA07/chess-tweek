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
- **The commit response** carries the Game Review's finding for the committed move, for the coach card. It is not stored, so reading the game again does not repeat it.
- **`takeBack(account, game, ply)`** works on an owner move of the game itself, not one played before it began (`400` otherwise), still in the game (`409 guided_game_stale` otherwise):
  - its kept attempt becomes `retried`;
  - later moves, attempts, and answers are deleted;
  - the game is the owner's to move, unfinished again even if it had ended or been stopped.

  The change runs only if the game is still in the phase and ply that were read, so a take-back that crosses the opponent's reply changes nothing. Endpoint: `POST /api/training/guided-game/games/{id}/moves/{ply}/take-back`.
- **Start:** `POST /games` accepts `opponent: {kind: "stockfish"}` or `{kind: "common_replies", from, to}`. Without it, Stockfish plays; a misshapen one is `400`. Games and saved summaries return `opponent`, and each move returns `reply`.

## The page (interface)

- **The start screen:**
  - "Your opponent" offers the most played replies at 1400–1999 (the default) or Stockfish.
  - "Which reply" offers "Always the same rank" or "At random between", with selects from 1st to 12th. A first rank after the last disables Start.
  - The rating field becomes the Stockfish rating "where no games are left".
- **During the game:**
  - Beside the board, under "Your move", the "Your last move" panel gives Stockfish's verdict with the better move, its line, Stockfish's answer, "Take back", and the coach card right after the move. The page keeps the finding while that move is still the owner's last one.
  - The panel is hidden while the owner moves again where a move was taken back, because it names the better move.
  - The opponent's turn says whether it is looking up the most played replies or Stockfish is thinking, and offers "Ask again" after a failure.
- **"What players at 1400–1999 played":** it reads `/api/explorer/lichess` with the same speeds and ratings, for the position before the owner's last move and before the opponent's last reply, and marks the move played. The position the owner is about to move in is never shown.
- **The record:** it names how each common reply was chosen, or that Stockfish played because no games were left, and offers "Take back" on every owner move.

## Straight to the board (interface)

Owner request after the first version: no screen in between. Guided Game now opens on a board in the standard starting position, ready to play, with the choices on the right in the "New game" panel. The owner's game lists, "Your last 10 analyzed games" and "Favorites", are always under the board (a follow-up request), and choosing a game there selects "One of your games". The saved games are listed below.

- **The first move:** a move made on the board starts the game with the choices shown (`POST /games`). It is then committed as the first move with nothing ticked on the checklist (`POST /games/{id}/moves/{ply}`), so it is judged like every other. If the commit fails, the game is open and says the move could not be saved, to play it again.
- **The opponent moves first** (Black, or a game position where the opponent is to move): the board waits and Start begins the game.
- **A chosen game** appears on the same board just before the owner's first mistake. The board's own step buttons, through its `navigation`, and the arrow keys move it to any position. The separate chosen-game board is gone.
- **The default:** "Start from" defaults to the standard position, so the board is always playable at once.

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
  - the coach card kept after the reply;
  - take-backs from the panel and the record;
  - the Lichess pause and Ask again;
  - the most played table with the played move marked.
- **Browser check:** the setup and play screens were checked in a browser against the development server, with the API answered by sample data.
