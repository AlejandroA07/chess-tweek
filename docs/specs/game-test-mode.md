# Game view and Test mode

Owner decisions of 2026-12-24 and 2026-12-25 for issue #228: analyze one game at a time in the game's own view, then play its puzzles in move order as a Test mode.

## Game cards

- A card in a Games list shows the game's information and a **Delete** button. It has no analyze buttons and no selection.
- Clicking the card opens the game view.
- A game whose puzzles are all solved carries a tag on its card and in its view.
- *As built:* the favorite star stays on the card, because Favorite Games and Practice positions depend on it. The card still says which sides are analyzed and when one is being analyzed.

## Game view

- A board at the starting position, with **Analyze** and **Delete** beside it.
- After the analysis the owner steps through the game and sees every move, every inaccuracy, mistake and blunder, and Stockfish's best move and evaluation. The analysis creates the game's puzzles, from the start of the game to the end, and a **Test mode** button appears.

## Owner decisions

1. **Storage.** A game's puzzles stay Own Puzzles, listed per game in move order. The Training Lists keep working. The Own Puzzles screens stay, with one confirmed "Delete all Own Puzzles".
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

All twelve decisions are built (issue #228). The later summary of causes across games (decision 10) is not part of it. The notes below record the values chosen while building, which the owner can change.

- **Analyze (3, 4).** One **Analyze** button analyzes both sides; a game with one side analyzed earlier is offered the other. A game's passes get a quarter of the engine profile's node budgets, and each analysis stores the budgets it ran with. Other features keep the profile's own budgets.
- **Puzzles of a game (1, 8).** Opening an analyzed game makes its puzzles when it has none, so they come back as New after "Delete all Own Puzzles". Discarded puzzles stay out of Test mode.
- **Test mode (5).** Its board, panel and questions follow `puzzle-questions.md`. Each move of the game stays 0.9 seconds on the board. A puzzle's Solve Time starts when the board reaches it. A run is kept until the next one starts. Show solution finishes the puzzle but not the test. The tag stays when puzzles are deleted and goes with the game. A game without errors has no Test mode and no tag.
- **Delete (6).** A game cannot be deleted while it is being analyzed. Restoring brings back the game only, not its analysis, notes, puzzles, star or tag.
- **Questions and causes (7, 10).** They appear at the owner's own labelled moves. A cause saves when tapped and an answer when its field is left; an answer holds up to 2,000 characters.
- **Time pressure (11).** A labelled move is flagged when its turn began with at most a tenth of the starting time left, counted as at least 10 seconds and at most two minutes. Correspondence games and games without clock times have no flags.
- **Left theory (12).** The repertoire comparison is local and always shown: the last position of the game that a repertoire of the owner's color has a move for, reached by any move order, in the first 30 moves of both sides. The Lichess comparison still runs on request. With Lichess connected it asks for blitz, rapid and classical games in the explorer's rating group of the owner's rating in that game, and a move has left theory when it was played in fewer than 100 of them or in under 1% of those that reached the position. Otherwise it asks Masters games, where a move with at most one game has left theory. A Chess.com rating is used as it is, although the two sites' ratings differ.

## Show me why

Owner request of 2026-12-29 for issue #280: an explanation of the best move that is not mostly reading. It is in Test mode once a puzzle is done, and in the review at each move under review.

- It plays two short lines on the board, one after the other: what follows the move that was played, then what follows the best move. The evaluation bar beside the board shows Stockfish's verdict on each.
- When the analysis proved a tactic, the position that shows it stays longer. Arrows and ringed squares mark the pieces, and a few words name the idea, such as "Fork: king and rook".
- When it proved none, the lines play and the page says so. It gives no reason of its own.
- **Read about ...** opens the Wikipedia page on the named idea. For undefended and trapped pieces it opens Wikipedia's glossary of chess, because they have no page of their own.

As built, for the owner to change:

- Only the stored analysis is used. Nothing is calculated again.
- A line shows at least four moves, two moves past its idea, and at most twelve. A mate plays to its end within those twelve.
- A position stays 1.6 seconds, and the one that names the idea 3.6 seconds. Pause and the arrows stop it.
- A move that leads to several tactics shows one for each line, the first the analysis lists. A back-rank mate is named as such.
