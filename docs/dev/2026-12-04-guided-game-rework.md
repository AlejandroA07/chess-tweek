# Guided Game: the rework (Stage 10B Part 3c)

Builds on Part 3a (`2026-12-03-guided-game-core.md`) and Part 3b (`2026-12-03-guided-game-page.md`). Scope: the owner decisions of 2026-12-04 under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`. No dependency was added.

## Why

The owner tried the merged page. They found three problems:
- The game always began at move 1. The owner wants to practise the positions where they went wrong.
- They had to write four answers before every move, including 1. e4 or 1. d4.
- An arrow appeared on their move without explanation.
- A long review followed a move Stockfish found no error in.

The research already warned against a long mandatory form on every move (`11-thinking-process-practice-research.md`, finding 5).

## Starting at a wrong move (backend)

- **Migration V31** adds two columns to `training_guided_game`:
  - `start_fen`, which defaults to the standard position;
  - `opening_plies`, from 0 to 200, which defaults to 0.

  Existing games are unchanged.
- **Earlier moves:** `GuidedGames.start` takes a start FEN and the moves played from it before the game begins. The service checks that the moves are legal and that the game has not ended after them.
  - These moves are stored as the game's first moves, marked by `opening_plies`, so plies, replay, the stale-request checks, and the 600-ply limit work unchanged.
  - They are neither the owner's attempts nor Stockfish's replies.
  - The game begins with whichever side is to move.
- **The owner's wrong moves:** `OwnPuzzleTraining.kept` lists the account's Own Puzzles that are not discarded, newest source game first. `GET /api/training/guided-game/mistakes` returns at most 500 of them:
  - id;
  - label and phase;
  - opening;
  - site;
  - ply;
  - game date.
- **Starting at one:** `POST /api/training/guided-game/games` with `{rating, ownPuzzleId}` and no side goes to `GuidedGamePlay.startFromMistake`. It:
  1. finds the account's kept Own Puzzle;
  2. reads its stored game through `GameReviews`;
  3. starts from the game's initial FEN with every move before the wrong one, the owner playing the side that made it.

  A missing, discarded, or foreign Own Puzzle gives `404 own_puzzle_not_found`, and so does a game that is no longer stored or a mistake after ply 201. The client never sends a position or moves.
- **History:** the first version of this branch started where theory ended, from Game Review and "Study this variation" links. The owner replaced it the same day. Those links and the client-supplied start position were removed, and V31 was kept as applied, because the owner's database already has it.

## Only errors are reviewed (backend)

- **A clean move:** `propose` keeps a move whose review has label `none` and mate event `none` at once. The attempt is stored as `kept`, the move is played, and the game goes to Stockfish's turn or ends. Keep on it is refused as stale.
- **An error:** any other review, including a missed or allowed mate without a label, waits for Keep or Retry as before.
- **The finding:** `GuidedGamePlay.commit` returns the Game Review's finding (`MoveJudge.Judgement.review`), the same finding the playthrough's coach card uses. The commit response carries it as `finding` only while that move is under review.
  - It is not stored, so a reopened game under review shows the review without the coach card.
  - The interface rejects a finding that does not belong to the pending move.

## The page (interface)

- **The start screen** offers "Start from": one of your mistakes, the default when there are any, or the standard starting position.
  - A select lists "Any of them, chosen at random" and each mistake, for example "Blunder at move 14. (Italian Game), 1 Dec 2026". A random choice is made in the browser among the listed ones.
  - The side is asked only for the standard position.
  - With no mistakes yet, the screen says how they are created.
  - If a mistake can no longer be played, a message says so.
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
- `OwnPuzzleTrainingServiceTest`: `kept` leaves out discarded puzzles and other accounts'.
- `GuidedGameControllerTest`:
  - the finding returned only with the move under review, and not on a later read;
  - a clean move kept with no finding;
  - the mistakes list;
  - a game started at a mistake as the side that made it;
  - refused starts: an Own Puzzle with no stored game, an unknown or foreign one, with a side, or with a bad rating;
  - a disconnected list and a cross-origin start.
- `DatabaseFoundationTest` now expects 31 migrations.
- `GuidedGame.test.tsx`:
  - the start screen: a chosen and a random mistake, a mistake that can no longer be played, the standard position, and no mistakes yet;
  - the review board opening on Stockfish's reply;
  - the checklist and the exact commit body;
  - the review with the coach card;
  - Keep and Stockfish's reply;
  - a clean move going straight on;
  - a failed commit keeping the ticks.

## Security checklist

- **Input:** the client sends only an Own Puzzle id and a rating. The position and moves come from the account's own stored game, are replayed as legal moves, and are capped at 200.
- **Authorization:** the Own Puzzle and its game are read for the authorized account only, so another account's id gives 404.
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
