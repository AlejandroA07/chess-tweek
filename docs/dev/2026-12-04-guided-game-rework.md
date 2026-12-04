# Guided Game: the rework (Stage 10B Part 3c)

Builds on Part 3a (`2026-12-03-guided-game-core.md`) and Part 3b (`2026-12-03-guided-game-page.md`). Scope: the owner decisions of 2026-12-04 under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`. No dependency was added.

## Why

The owner tried the merged page. They found three problems:
- The game always began at move 1. The owner wants to practise the positions where they went wrong.
- They had to write four answers before every move, including 1. e4 or 1. d4.
- An arrow appeared on their move without explanation.
- A long review followed a move Stockfish found no error in.

The research already warned against a long mandatory form on every move (`11-thinking-process-practice-research.md`, finding 5).

## Starting in one of the owner's games (backend)

- **Migration V31** adds two columns to `training_guided_game`:
  - `start_fen`, which defaults to the standard position;
  - `opening_plies`, from 0 to 200, which defaults to 0.

  Existing games are unchanged.
- **Earlier moves:** `GuidedGames.start` takes a start FEN and the moves played from it before the game begins. The service checks that the moves are legal and that the game has not ended after them.
  - These moves are stored as the game's first moves, marked by `opening_plies`, so plies, replay, the stale-request checks, and the 600-ply limit work unchanged.
  - They are neither the owner's attempts nor Stockfish's replies.
  - The game begins with whichever side is to move: the owner, or Stockfish.
- **Favorites (migration V32):** `game_review_favorite` holds the account's starred games, with a foreign key to the stored game (deleted with it), at most 200 per account.
  - `GameShortlists` (in `gamereview`, implemented by `JdbcGameCatalog`) stars, unstars, and lists favorites, most recently starred first.
  - It also lists the 10 games whose own moves were analyzed most recently.
  - `GET /api/games/favorites` returns the favorites' references. `PUT` and `DELETE /api/games/{source}/{id}/favorite` star and unstar a game: same-origin writes, for the account's own stored games only (`404 game_not_found` otherwise, `409 too_many_favorite_games` past the limit).
- **The games to start from:** `GET /api/training/guided-game/start-games` returns `recent` (the 10 most recently analyzed) and `favorites`, each a Games card with a `favorite` flag.
- **Starting:** `POST /api/training/guided-game/games` with `{rating, game: {source, id}, ply}` and no side goes to `GuidedGamePlay.startFromGame`.
  - It reads the account's stored game through `GameReviews`.
  - It starts from the game's initial FEN with its first `ply` moves, the owner playing their colour in that game.
  - A game that is not the account's, a ply past its end, or a position where the game has ended gives `404 game_not_found`. A ply outside 0 to 200 is refused with `400`.
  - The client never sends a position or moves.
- **History:** two earlier versions of this branch were replaced the same day at the owner's request, and their code was removed:
  - starting where theory ended, from Game Review and "Study this variation" links;
  - starting at a random kept Own Puzzle, which opened an endgame.

  V31 was kept as applied, because the owner's database already has it.

## Only errors are reviewed (backend)

- **A clean move:** `propose` keeps a move whose review has label `none` and mate event `none` at once. The attempt is stored as `kept`, the move is played, and the game goes to Stockfish's turn or ends. Keep on it is refused as stale.
- **An error:** any other review, including a missed or allowed mate without a label, waits for Keep or Retry as before.
- **The finding:** `GuidedGamePlay.commit` returns the Game Review's finding (`MoveJudge.Judgement.review`), the same finding the playthrough's coach card uses. The commit response carries it as `finding` only while that move is under review.
  - It is not stored, so a reopened game under review shows the review without the coach card.
  - The interface rejects a finding that does not belong to the pending move.

## The page (interface)

- **The start screen** offers "Start from": one of your games, the default when there are any, or the standard starting position.
  - For a game, two panels list "Your last 10 analyzed games" and "Favorites", each entry with its result, opponent, colour, date, opening, speed, and the favorite star. Starring in one list updates the other at once and is undone if the request fails.
  - A chosen game is read with the Game Review data. Its board opens just before the owner's first inaccuracy, mistake, or blunder in their own-moves analysis, or at the start when there is none.
  - The step buttons and the arrow keys move to any position, and "Start from this position" starts there. The side is not asked.
  - If a game cannot start at the shown position, a message says so.
- **Games:** each card has the favorite star beside its date. The favorites are read once when Games opens, and a failed change puts the star back.
- **The owner's turn:**
  - The "Your move" panel shows the facts, including the owner's last move and its label.
  - Below it, a "Before you move" checklist shows the routine's titles and cues. The Read cue asks about the start before the first move of a standard game.
  - Nothing is required. The move is committed when it is made on the board.
  - Ticked items are sent as the answer "Checked" and unticked ones as Not sure, at the `cues` help level. The server's answer format is unchanged.
  - If the commit fails, the board is drawn again without the move, and the ticks are kept.
- **The review**, after an error only, shows:
  - the label sentence;
  - "Better was" with Stockfish's move and its line;
  - Stockfish's answer to the owner's move;
  - which checklist items were ticked;
  - Retry and Keep;
  - the shared coach panel (Why?, What should I train?).
- **The game record:** moves are numbered from the start position's move number and side to move. The moves before the start are marked "from your game", and the last one is named "White/Black played in your game".
- **The review board** opens on Stockfish's reply to the move (or on its better move), not at the end of its 8-move line, and the rest of the line can be stepped through.
  - `InteractiveChessBoard` takes `shownMoves` for this.
  - The owner had reported 8.c4, judged a blunder, with their bishop "appearing on c6". The verdict was right: 8.c4 allowed ...Bb4, pinning the queen on d2 to the king, and the knight on c6 covers b4. The board had simply opened after Stockfish's whole line, where the bishop had gone on to c6.

## Tests

- `GuidedGamePersistenceTest`:
  - a clean move kept at once, with Keep refused;
  - a missed mate waiting for review;
  - a game from earlier moves, for each side, kept across a restart with its plies and summary;
  - a game from a FEN ending in checkmate;
  - refused starts: an illegal move, a bad FEN, an ended position, and more than 200 moves.
- `GameShortlistsPersistenceTest`:
  - favorites are the account's own stored games, most recently starred first, kept across a restart;
  - starring twice, another account's game, or a missing game;
  - the limit of 200;
  - the 10 most recent own-move analyses, leaving out opponent-only analyses and other accounts.
- `GameFavoritesControllerTest`: star, list, and unstar; another account's game, malformed references, a cross-origin write, and a missing session.
- `GuidedGameControllerTest`:
  - the finding returned only with the move under review, and not on a later read;
  - a clean move kept with no finding;
  - the games to start from, with their favorite flags, for the owner only;
  - starting in a game at a ply, as the owner's colour, with the owner or Stockfish to move;
  - refused starts: a game that is not stored or is another account's, a ply past its end, a missing, negative, or too large ply, a malformed game, a side, a bad rating, and a cross-origin start.
- `DatabaseFoundationTest` now expects 31 migrations.
- `GuidedGame.test.tsx`:
  - the start screen: the two lists, starring from one into the other, a game opening before the first mistake, stepping with the buttons and keys, starting from another move, a position that cannot start, the standard position, and no games yet;
  - the review board opening on Stockfish's reply;
  - the checklist and the exact commit body;
  - the review with the coach card;
  - Keep and Stockfish's reply;
  - a clean move going straight on;
  - a failed commit keeping the ticks.

## Security checklist

- `App.test.tsx`: the Games stars, pressed for a stored favorite, starring and unstarring a game.
- **Input:** to start in a game, the client sends only a game reference, a ply, and a rating. The position and moves come from the account's own stored game, are replayed as legal moves, and are capped at 200. A star is a game reference, parsed with `GameRef.parse`.
- **Authorization:** games and favorites are read and written for the authorized account only, so another account's game gives 404. Star and unstar are same-origin writes.
- Every endpoint still needs the authorized account, and every write needs the same local origin.
- **Output:** the finding holds only engine lines, labels, and numbers. The interface parses it with the Game Review's parser.
- **Not applicable:** uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not yet played the reworked page.

## Stepping through moves on every board (owner request, 2026-12-04)

- **The shared `InteractiveChessBoard`** now has four step buttons under the board, named "First position", "Previous move", "Next move", and "Last position" and shown as `|<`, `<`, `>`, `>|`, as in the Game Review. With the board focused, the left and right arrow keys, Home, and End do the same.
  - A mouse press on the board focuses it, so the keys work after a click even where a browser does not focus a clicked button.
  - By default the steps move through the board's own history: the moves played or shown on it, such as a review line.
  - With the new `navigation` prop, they move through the moves the page keeps instead. The explorer and the playthrough now use this, and their Start, Back, Forward, and End text buttons are gone. Flip Board stays.
- **"Study this variation"** uses the non-interactive board. It now has the same step buttons (`BoardSteps`), and the board is focusable with the same keys.
- **The Game Review** already had both and is unchanged.
- **Tests:**
  - `ChessBoard.test.tsx`: the board's own history through the buttons and the keys after a click, and a page's moves through `navigation`, with nothing done at the start.
  - `OpeningStudy.test.tsx`: the keys.
  - The explorer, playthrough, and study tests use the new button names.

## Review fixes before the pull request (2026-12-05)

A standards review and a spec review of the branch found no hard violations. These smaller defects were fixed:
- **The first mistake** now also counts a missed or allowed mate without a label, as the review step already did.
- **A first mistake after 200 half-moves:** the board opens at the last position a game can start from. The note under the board now says half-moves.
- **Stars:**
  - In Games and in Guided Game, every star waits while a change is saved, so two quick clicks cannot cross.
  - A failed change is undone with a message, for example when 200 favorites are already kept.
  - A lost session is handed to the shell.
  - In Games, a notice says when the favorites could not be loaded.
- **Keyboard:** the shared board can be reached with Tab and shows a focus ring there. The study board and the chosen game's board are named groups, and the chosen game's board has a focus ring.
- **Leftovers:** a misplaced doc comment in `boardPosition.ts`, the "wrong move" wording in `GuidedGames`, and an unused frontend error code were fixed or removed.

Left as judgement calls for later:
- the stepping logic repeated in `ChessBoard`, `OpeningStudy`, the explorer, the playthrough, and Guided Game;
- `GameShortlists` living in `JdbcGameCatalog`;
- the Games-card assembly in `GuidedGameController`;
- the 200 limit written in four places;
- the Why? card is still not stored, so a reopened game under review shows the review without it.
