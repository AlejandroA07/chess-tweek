# Playthrough with Stockfish, part 5c: "Why"

Stage 10 Part 5c explains a playthrough move the way the Game Review explains a finding (`docs/planning/03-delivery-plan.md`, Stage 10: "'Why' comes only from Stockfish's lines and the proven tactic and observation rules"). No dependency was added, and no text is generated: every sentence comes from the existing coach card.

## The finding (backend)

- `MoveJudge.Judgement.review` is a `GameReviews.JudgedMove`, the Game Review's own finding. `StockfishMoveJudgeService` builds the same stored-move record that a game analysis stores from the two searches, with every MultiPV line, and passes it to `GameReviewService.judgedMove`. A playthrough move therefore gets the same things as a game move:
  - the lines with SAN;
  - the proven tactic labels;
  - the positional observations;
  - the only-move signal.
- **Ply:** counted from the game's start, using the position's move number, so the coach numbers moves as the board does.
- **Phase:** the Game Review's inferred rule applied to the one position: the opening for the first 20 plies, the endgame once no queen remains and non-pawn material is at most 20, and the middlegame otherwise.
- **Pass:** `quick` or `deep`, after the chosen depth.
- **The opponent's previous move:** some tactic rules look one move back. The request may carry `previous: {fen, move}`, the other side's move into the judged position. The server replays it and refuses a move that does not reach the position (`invalid_playthrough_request`, before the session check). The interface sends it whenever the owner moves after a reply; the first move from the study position has none.

## The coach panel (interface)

- The Game Review's coach panel moved, unchanged, into `CoachPanel.tsx` with its styles. Both views use it.
- `coachCardAfter(finding, afterFen, owner)` builds the card from the position after the move. `coachCard` now delegates to it with the game's position.
- After an Inaccuracy, Mistake, or Blunder, the playthrough shows the coach panel under the judgement, worded for the owner ("your expected score").

## Tests

- `StockfishMoveJudgeServiceTest`: the finding's ply, SAN, phase, pass, label, expected scores, and lines with SAN; the phase rule for the opening, middlegame, and endgame; a previous move that does not reach the position is refused.
- `PlaythroughControllerTest`: the finding in the response, and the previous move passed on or refused before the session.
- `Playthrough.test.tsx`: the coach panel's Why and training answers for a mistake, and the previous move sent after a reply.
- `GameReview.test.tsx` and `coach.test.ts` cover the moved panel and the unchanged card.

## Security checklist

- **Input:** the previous move is parsed and replayed on the server and must reach the judged position. Nothing from it reaches Stockfish.
- **Output:** the finding holds only engine lines, labels, and numbers, parsed strictly in the interface with the Game Review's parser.
- **Not applicable:** storage, uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not played a playthrough in the running app yet.
