# Guided Game: the rework (Stage 10B Part 3c)

Builds on Part 3a (`2026-12-03-guided-game-core.md`) and Part 3b (`2026-12-03-guided-game-page.md`). Scope: the owner decisions of 2026-12-04 under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`. No dependency was added.

## Why

The owner tried the merged page. They found three problems:
- They had to write four answers before every move, including 1. e4 or 1. d4.
- An arrow appeared on their move without explanation.
- A long review followed a move Stockfish found no error in.

The research already warned against a long mandatory form on every move (`11-thinking-process-practice-research.md`, finding 5).

## Starting where theory ended (backend)

- **Migration V31** adds two columns to `training_guided_game`:
  - `start_fen`, which defaults to the standard position;
  - `opening_plies`, from 0 to 200, which defaults to 0.

  Existing games are unchanged.
- **Start request:** `POST /api/training/guided-game/games` also accepts `startFen` (optional) and `moves` (UCI, at most 200).
  - The controller refuses the request with `invalid_training_request`, before any game is stored, when any of these hold:
    - a move is not UCI;
    - the FEN does not parse as a legal standard position;
    - a move is illegal;
    - the game has already ended after the moves.
  - The service checks the same things again.
- **Opening moves** are stored as the game's first moves, marked by `opening_plies`, so plies, replay, the stale-request checks, and the 600-ply limit work unchanged. They are neither the owner's attempts nor Stockfish's replies. The game begins with whichever side is to move: the owner, or Stockfish.
- `Game` and the response carry `openingPlies`. The game's end on the board is computed from `start_fen`.

## Only errors are reviewed (backend)

- **A clean move:** `propose` keeps a move whose review has label `none` and mate event `none` at once. The attempt is stored as `kept`, the move is played, and the game goes to Stockfish's turn or ends. Keep on it is refused as stale.
- **An error:** any other review, including a missed or allowed mate without a label, waits for Keep or Retry as before.
- **The finding:** `GuidedGamePlay.commit` returns the Game Review's finding (`MoveJudge.Judgement.review`), the same finding the playthrough's coach card uses. The commit response carries it as `finding` only while that move is under review.
  - It is not stored, so a reopened game under review shows the review without the coach card.
  - The interface rejects a finding that does not belong to the pending move.

## The page (interface)

- **New route:** `#/training/thinking/game/start[/from/{fen}][/line/{uci,...}]/as/{white|black}`, built and parsed in `guidedGameRoute.ts` with the explorer's grammar.
- **"Play on in Guided Game" links:**
  - **Game Review, "Find where theory ended":**
    - When the owner left theory, the game starts before that move, so they choose it again.
    - When the opponent left, it starts after the opponent's move, so the owner answers it.
    - The owner's side comes from who made that move.
  - **"Study this variation":** the shown position (main line, Masters game, or study chapter), as the side at the bottom.
- **The start screen:** given a position, the screen offers "This position, after N opening moves" with a small board, or the standard starting position. Without one, it says how to start from where theory ended.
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
- **The game record:** moves are numbered from the start position's move number and side to move, and opening moves are marked "opening".

## Tests

- `GuidedGamePersistenceTest`:
  - a clean move kept at once, with Keep refused;
  - a missed mate waiting for review;
  - a game from opening moves, for each side, kept across a restart with its plies and summary;
  - a game from a FEN ending in checkmate;
  - refused starts: an illegal move, a bad FEN, an ended position, and more than 200 moves.
- `GuidedGameControllerTest`:
  - the finding returned only with the move under review, and not on a later read;
  - a clean move kept with no finding;
  - starting from moves and from a FEN;
  - refused starts, with no engine call.
- `DatabaseFoundationTest` now expects 31 migrations.
- `GuidedGame.test.tsx`:
  - the start route;
  - the start screen with and without a position;
  - the checklist and the exact commit body;
  - the review with the coach card;
  - Keep and Stockfish's reply;
  - a clean move going straight on;
  - a failed commit keeping the ticks.
- `GameReview.test.tsx` and `OpeningStudy.test.tsx` cover the new links.

## Security checklist

- **Input:** the start FEN, the moves, and their count are validated in the controller and again in the service. Nothing from them reaches Stockfish before it is replayed as legal moves.
- **Authorization:** unchanged. Every endpoint needs the authorized account, and every write needs the same local origin.
- **Output:** the finding holds only engine lines, labels, and numbers. The interface parses it with the Game Review's parser.
- **Not applicable:** uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not yet played the reworked page.
