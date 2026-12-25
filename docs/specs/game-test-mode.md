# Game view and Test mode

Owner decisions of 2026-12-24 and 2026-12-25 for issue #228: analyze one game at a time in the game's own view, then play its puzzles in move order as a Test mode.

## Game cards

- A card in a Games list shows the game's information and a **Delete** button. It has no analyze buttons and no selection.
- Clicking the card opens the game view.
- A game whose puzzles are all solved carries a tag on its card and in its view.
- *As built:* the favorite star stays on the card, because Favorite Games and Guided Game depend on it. The card still says which sides are analyzed and when one is being analyzed.

## Game view

- A board at the starting position, with **Analyze** and **Delete** beside it.
- After the analysis the owner steps through the game and sees every move, every inaccuracy, mistake and blunder, and Stockfish's best move and evaluation. The analysis creates the game's puzzles, from the start of the game to the end, and a **Test mode** button appears.

## Owner decisions

1. **Storage.** A game's puzzles stay Own Puzzles, listed per game in move order. Guided Reasoning and the Training Lists keep working. The Own Puzzles screens stay, with one confirmed "Delete all Own Puzzles".
2. **Which moves.** Every My Moves inaccuracy, mistake and blunder becomes a puzzle.
3. **Side.** Puzzles come from the owner's moves only. The move-by-move view shows Stockfish's evaluation and best move for every move, the opponent's included.
4. **Speed.** The two-pass analysis stays: a quick pass on every position and a deeper pass on suspected errors. It uses all of the profile's threads. The target is about 20 to 30 seconds per game, with a progress bar.
5. **Test mode.** The game plays itself at a moderate speed and stops at each puzzle. Tries are unlimited, with a Hint (highlights the piece to move) and Show solution. After the right move the owner clicks **Continue**. Results count through the existing Training List rules. The tag is earned when every puzzle is solved in one run from first to last, hints allowed.
6. **Delete.** Confirmed. It removes the game, its analysis and its puzzles. Deleted games are remembered, so the next retrieval skips them. Settings lists them so one can be restored.
7. **Review questions,** under the board at each move under review: Why did I make this move? Why is it not good? Why is the engine's suggested move better? Is there a takeaway? A takeaway is a note kept with the game and the move. Background: `docs/research/grandmaster-questions.md`.
8. **Lists.** The Analyzed list becomes **Reviewed**: analyzed games, with the tag shown. Old analyses stay and open in the new view. A game analyzed before this change gets its puzzles in move order the first time it is opened.
9. **Back link.** It returns to the list the game was opened from, with its filters. A game opened from anywhere else goes back to the Games Dashboard.
10. **Cause taps.** Beside "Why did I make this move?", one-tap causes for a mistake (for example missed a tactic, miscalculated, did not see the threat, time pressure, wrong plan), plus the free note. The game view, and later a summary across games, shows the most common causes.
11. **Time pressure.** A mistake made with little time left is flagged, from the clock times in the Lichess and Chess.com games.
12. **Left theory.** The view marks the move where the game left known theory, against the owner's Repertoires and the Lichess explorer at the owner's rating.

Automatic analysis was removed first (#237). Analysis starts only from the game view, one game at a time.

## Building it

Issue #228 tracks what is left. The first part covers the cards without analyze buttons or selection, and the back link (decision 9).
