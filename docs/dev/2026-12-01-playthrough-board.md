# Playthrough with Stockfish, part 5b: the board, the evaluation bar, and branches

Stage 10 Part 5b is the interface of the interactive playthrough (`docs/planning/03-delivery-plan.md`, Stage 10, "Decisions (owner, 2026-12-01)"). It uses the Part 5a endpoints (`docs/dev/2026-12-01-playthrough-move-judge.md`). No dependency was added.

## Starting

- "Play from here as {White|Black}" under the study board starts at the shown position: the main line (the variation, theory's end, or Stockfish's continuation), a Masters game, or a study chapter. These are the three entry points of the owner's 2026-11-27 decision.
- The owner plays the side at the bottom of the board; Flip Board first to play the other side. When the other side is to move at the start, it moves first (`/api/study/playthrough/reply`).

## Playing

- The board is the shared `InteractiveChessBoard`. It now takes an optional engine `arrow`, drawn as the best-move arrow until the owner draws their own arrows.
- Each owner move is sent with the shown position, the chosen depth, and whether the line is still in theory. The board shows the move while Stockfish judges it and goes back if the request fails.
- After Stockfish's choice the board moves on to the other side's reply. After any other move it stays on the owner's move with the better move's arrow, "Take back and play it", and "Keep my move". The reply is already known, so keeping the move needs no request. A weaker move that ended the game offers only "Take back and play it".
- Checkmate or stalemate is stated whichever side delivered it, and the board then accepts no move.
- While a game analysis holds Stockfish (`engine_busy`), the panel says that it is waiting and asks again every 5 seconds until Stockfish is free, or until "Stop waiting" or "End playthrough".
- Depth: Quick (the default) or Deep, chosen in the panel and used from the next request on.

## Branches (`playthroughTree.ts`)

- Every position is a node: the start, owner moves with their judgement, and replies with their source and theory state.
- A move from an earlier position adds a branch. Each node remembers the child shown last, so Forward, End, and the move list follow the branch the owner was in. "Other moves from here" lists the other branches.
- A move played before from the same position is shown again without a request.
- The tree lives in the page only. Leaving the playthrough discards it (owner decision, 2026-12-01). Saving to Games is Part 5d.

## Evaluation bar

- The Game Review's bar moved into `EvaluationBar.tsx` with its styles, unchanged, and both views use it.
- A position's evaluation is Stockfish's search of that position when the owner moved from it. After the other side's move it is the reply's own evaluation (Part 5a). Otherwise it is the search after the owner's move that led to it. Before the first search there is no bar.

## Shared text

`studyText.ts` holds the study's move numbering and its Lichess and Stockfish failure wording, now shared by the study page and the playthrough.

## Tests

- `playthroughTree.test.ts`: moving on after Stockfish's choice, staying on another move, a move that ended the game, branches and the shown line, and the other side's first move.
- `Playthrough.test.tsx`:
  - the judgement and the Masters reply, with the request and the evaluation bar;
  - a mistake with the arrow, Keep my move, Take back and play it, and both branches kept;
  - the other side moving first, and the Deep depth;
  - an engine problem with Try again;
  - waiting for a busy Stockfish, asking again, and stopping the wait;
  - the bar following the other side's move;
  - a reply that ends the game, and taking back a weaker move that ended it;
  - a Lichess failure, and ending the playthrough;
  - a lost session.
- `OpeningStudy.test.tsx`: starting from a main-line position as the side at the bottom, and ending with focus back on the start button.
- `GameReview.test.tsx` covers the moved evaluation bar unchanged.

## Security checklist

- **Input:** moves come from the board and are checked again on the server (Part 5a). Server answers are parsed strictly: allowlisted labels and sources, bounded lines, legal-move text patterns, and scores within range.
- **Authorization and request forgery:** unchanged from Part 5a. A lost session is handed to the app.
- **Not applicable:** storage, uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not played a playthrough in the running app yet.
