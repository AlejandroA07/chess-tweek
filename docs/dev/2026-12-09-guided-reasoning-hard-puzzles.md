# Guided Reasoning on Hard to Solve Own Puzzles

Owner request, 2026-12-09: replace Guided Reasoning's curated worked examples, predictions, and full routines with the owner's hardest puzzles, with every question to ask before a move beside the board. The board plays from the puzzle position, says Solved when the solution is complete, and lets the owner keep playing.

## Owner decisions

- **Source:** only the Own Puzzles in the Hard to Solve Training List: the puzzles from the owner's own games with two or more wrong moves or a hint. Library Puzzles are not included.
- **Counts as repetition:** Guided Reasoning starts the same Practice Session as Puzzles → Own Puzzles → Own Repetition → Hard to Solve (`POST /api/training/own-puzzles/repetition/hard_to_solve/sessions`). Its results move puzzles between Training Lists by the usual rules. Because an account has one Own Puzzles Practice Session at a time, starting one in either place ends the other, and the page says so.
- **After the solution:** the board stays open and either side can be moved. Those moves are not checked or saved. Stockfish does not reply.

## What changed

- `frontend/src/GuidedReasoning.tsx` builds a `PlayerSource` for the shared `PuzzlePlayer`, using the Own Puzzles API, and renders `ReasoningQuestions` beside the board. The questions are grouped into What changed?, Safety, Checks, captures, threats, Candidates, Calculate, and Before I move (`frontend/src/guidedReasoningQuestions.ts`). They extend the Read, Choose, Test, Verify routine. The questions are a plain list to read. A first version had checkboxes with a count of the questions asked; the owner chose a plain list instead (2026-12-09).
- `PuzzlePlayer` gains optional `aside`, `wrongText`, `solvedText`, and `noHeader` fields. Every other puzzle page leaves them unset and behaves as before. With `aside`, the puzzle panel moves under the board and the side section fills the right-hand column from the top of the board (owner request after the first version); narrow windows stack the board, panel, and side section. With `noHeader`, the title stays as a visually hidden second-level heading so the headings run in order: the page title, the hidden title, "White to move" and "Questions before you move", then the question groups.
- The Training Dashboard's Guided Reasoning card shows the number of Own Puzzles in Hard to Solve, from `GET /api/training/own-puzzles/repetition`, instead of positions answered.
- Disconnected, Guided Reasoning asks for the Lichess connection and sends no request.
- Removed from the interface: the theme overview, the position pages (`#/training/thinking/guided/<key>`), drafts, the worked-example and reference views, self-assessment, and the matching functions in `thinkingPracticeApi.ts`. The catalog is now loaded only for Puzzle Loop and Guided Game, which use its routine.

## Not changed

The backend is unchanged. The old Guided Reasoning endpoints, the service, the curated positions in `thinking-practice.json`, and the migration V27 tables remain, unused by the interface; their removal is listed for later consideration in the delivery plan. No dependency was added.

## Verification

`frontend/src/ThinkingPractice.test.tsx` covers the following:

- the dashboard status line, including an empty Hard to Solve list;
- the disconnected page;
- one session start, even under StrictMode;
- the questions and their count;
- the solved wording and the list outcome;
- moving both sides after the solution, with no further request;
- the questions again on the next puzzle;
- the empty-list explanation.

`node scripts/verify.mjs` passes.
