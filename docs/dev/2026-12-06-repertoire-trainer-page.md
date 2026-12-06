# Repertoire trainer page (Stage 12, Part 12b)

The page for the trainer whose rules and API are in `2026-12-06-repertoire-trainer-core.md`. The visual rules are in `DESIGN.md` under "Repertoire trainer view".

## Where it is

- "Train this repertoire" in the first panel of a repertoire's view (Openings → Repertoires → a repertoire) starts a session (`POST /api/repertoires/{id}/training`) and opens `#/openings/repertoires/training/{session}`, titled "Repertoire Trainer" in the header. The Openings sub-menu keeps "Repertoires" marked.
- No Training Dashboard card or sub-menu entry was added; the trainer lives with the repertoires it fills.

## Files

- `repertoireTrainerApi.ts`: the requests and the checks on every response (shared checks from `jsonChecks.ts`), and the failure codes mapped from the server's error codes.
- `RepertoireTrainer.tsx`: `TrainButton`, the trainer (board, status line, feedback, waiting notice, "End the session"), and the summary.
- `repertoireApi.ts`: the `trainer` route; `Repertoires.tsx` renders it.

## Behaviour

- The board takes a move only in `your_move` and `replay`. A wrong move is undone on the board, so the right move (drawn as the arrow) is played from the same position.
- A session found waiting (a reload, or an earlier problem) is taken on at once with `proceed`; a problem stays on screen with "Try again".
- A stale request (the session moved on) reloads the session and says so.
- A lost Lichess session goes to the app, as on every other page.

## Checks

- `RepertoireTrainer.test.tsx`: the route; a right move with the opponent's reply; a mistake with both scores, the note, the undo, and accepting a better move; a waiting session taken on and retried; the summary; a lost session; score and problem wording.
- `node scripts/verify.mjs` passes.
- Not yet checked live: the owner's real Stockfish and Lichess (the owner check in the delivery plan).
