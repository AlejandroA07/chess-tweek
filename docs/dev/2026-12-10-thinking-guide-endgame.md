# Thinking Guide: Conversion and Endgame (Part 3)

Scope and owner decisions: `docs/planning/15-thinking-guide.md` (decision 13). Parts 1 and 2 are in `2026-12-10-thinking-guide-opening-readiness.md` and `2026-12-10-thinking-guide-keep-lines.md`. Visual rules: `docs/app-material/DESIGN.md`, "Thinking Guide view".

## What the card does

Conversion and Endgame continues a line kept from Calculation, Attack and Defense, and Plans. It is played out against Stockfish's best moves until one of these happens:
- **Checkmate or stalemate.** The server reports these, as for every card. The sentence now names the winner: "Checkmate. You won the game." or "Checkmate. Stockfish won the game."
- **A draw by the rules.** The page reads these itself (`drawByRule` in `guideCards.ts`):
  - **Repetition:** the same position a third time in the whole game, the kept part included. Two positions are the same when the pieces, the side to move, the castling rights, and the en passant square are the same.
  - **The 50-move rule:** the position's halfmove clock reaches 100.
  - **Too little material:** kings alone, a king and one knight or bishop against a king, or kings with bishops only, all on squares of one colour.

As on the other cards, the line ends on the move that ended it. Stockfish's reply to an owner move that drew is dropped before the move enters the tree. Every earlier position can still be stepped back to and played from. The card is the last one, so it keeps nothing and shows no Keep button.

## The one server change

For a repetition, the page needs every position of the kept game, not only the moves. So each move of a kept line now carries the position after it:
- `ThinkingGuideLines.Move` gains `position`;
- the API's moves gain `fen`;
- the page checks it with the other fields.

Nothing is stored differently: the service already replays every move to read a line. There is no migration.

## Also changed

- The cards' `playable` flag and the "not playable yet" screen are gone, because every card can now be played.
- Conversion and Endgame's status line counts only the lines it can continue ("2 lines to continue").

## Tests

- `guideCards.test.ts`:
  - each draw rule, with the edge cases: one minor piece, two knights, bishops on one colour or on both colours, a pawn left, a clock of 99 and of 100, and a repetition with a different side to move;
  - only draws end the card.
- `ThinkingGuide.test.tsx`: a kept card 3 line continued in Conversion and Endgame, where taking the last knight ends the game as a draw, without Stockfish's reply and with nothing to keep; and the card's status line.
- `ThinkingGuideControllerTest` and `ThinkingGuideLinesPersistenceTest`: the position of each kept move.
