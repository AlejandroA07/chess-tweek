# Repertoires: the owner's own moves

Owner decisions of 2026-12-27, for issue #233. They replace the decision of 2026-12-06 that the moves are not edited by hand.

## Rules

1. **The owner makes every repertoire.** None comes with the app ([My Openings](my-openings.md), rule 8).
2. **A new repertoire is played on a board,** for both sides, and saved with one button. It can start later in the game: from an opening card or from the Explorer's "New repertoire from here".
3. **The name** follows the opening the moves reach, from the bundled opening table. The owner can write another one, add a subname of their own, and write a note for the whole repertoire. Two repertoires may share a name when their subnames differ. Notes on single positions stay.
4. **More lines:** in a saved repertoire, a move played on the board is saved only with its Save button. The button saves every move up to the shown one that the repertoire does not hold.
5. **One move of your own per position,** any number of replies for the other side. Saving another move of your own names the one it replaces. The moves that only the replaced one led to go too.
6. **Deleting a move** asks first, and also deletes the moves that only it led to. A position that another line still reaches keeps its moves.
7. **Existing repertoires stay** with their moves and training progress (migration V67). Moves the app added earlier cannot be told apart from the owner's.

## The page

8. **Layout:** the opening on the board and its variation are on the left, the board is left of the middle, and My Openings are listed by name on the right. Clicking an opening shows the repertoires connected to it. A new account sees only the board.
9. **No opening chosen:** a repertoire can be saved without an opening. It is then listed in this section until the owner connects it, in the form or in the list. When there are no openings, the page says so.

## Training

10. **Only saved moves.** Training replaces the earlier trainer, which added Stockfish's and Lichess's moves. It never changes a repertoire and writes nothing to the server. The earlier trainer's results stay in the database, unused.
11. **One or all:** each repertoire has a Train button, and each opening one for all its repertoires together. A line starts at the first move of the game. When an opening has repertoires for both sides, the owner picks the side, and each side has its own round.
12. **A wrong move** goes back, and the page names the right one. A line is finished only by following it to its last move. A move that leads only to lines finished in this round also goes back, with the next move to play.
13. **The other side** plays only saved replies that lead to an unfinished line: the most common in Lichess games first, or at random. Without Lichess the replies are random, and the page says so.
14. **After the last move** the owner takes the next line, plays on for both sides, or plays on against Stockfish. Stockfish's evaluation is off until asked for, and shows only a score.
15. **Progress** is one round. It stays when the page is left or reloaded, has a Reset button, and is gone when the app's browser tab closes.
16. **Move orders:** when two move orders reach one position, the replies after it are trained in full through the first order, and once through the others.
