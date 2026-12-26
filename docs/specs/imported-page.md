# Imported page

Owner decisions of 2026-12-25 for issue #250: one page, **Imported**, takes games and puzzle packages as pasted text or, since 2026-12-26, from a text file.

## Owner decisions

1. An import is text and a **title** the owner types. The text is pasted or, by the owner's decision of 2026-12-26, read from a file with **Choose file**. The title is only a label; the app reads nothing from it.
2. What was pasted decides what it becomes. A PGN game from the usual starting position is a **game**. A PGN entry with its own starting position is a **position** with its moves as the solution. A FEN is a position without a solution. One import can hold all three.
3. Everything imported appears only on the Imported page: not in Games, favorites, the Dashboard, My games in the openings explorer, Own Puzzles or Training Lists.
4. The positions of an import are a **package**, played one after the other in the order they were pasted.
5. A FEN has no solution, and Stockfish adds none. By the owner's decision of 2026-12-26 the pieces of both sides can be moved freely, and **Check my moves** has Stockfish name each move's error and the better move. Before that a FEN was only shown.
6. The formats are PGN and FEN. Pictures are not read.

## Values chosen while building

The owner can change these.

- **7. Imported games.** An imported game opens in the usual game view, with analysis and Test mode. Neither side is the owner's, so both are named by color, Test mode covers the mistakes of both, and the review questions and the comparison with repertoires are left out.
- **Playing a package (4).** A right move brings the solution's reply. Another move leaves the position unchanged, and any checkmate solves it. A position ends as solved, as shown when its solution was asked for, or as looked at when it has none. A solved position stays solved until Restart. Start and Continue open the first position still to do.
- **What is read (2).** Main lines only. A comment before the first move introduces a position; later comments could give the solution away and are dropped. A FEN stands on a line of its own and may leave out its two move counters. Only standard chess is read.
- **Choosing a file (1).** The browser reads the file and puts its text in the box, in place of what was there, where it can be checked before importing. Only the text is sent; the file's name is not stored and does not fill the title. A file that is not UTF-8 is read as Windows-1252, as older PGN files are. An empty file, one that is not text, or one over the limit is refused, and the box keeps its text.
- **Checking moves (5).** Check my moves is off until the owner turns it on, and the browser remembers the choice. Both sides' moves are checked with the Game Review's rules at the quick depth, as text only: no arrow and no score. Stockfish does not reply. The moves and what Stockfish says are not stored and do not change the position's progress. Positions with a solution keep checking against it.
- **What cannot be read.** Each entry with an illegal move, an unreadable position or no moves is listed with its reason before anything is stored, and the owner can import the rest.
- **Limits.** 2,000,000 characters and 2,000 games and positions in one import, 600 moves in a game, 200 imports, and 100 characters in a title.
- **Deleting.** Deleting an import or an imported game is final. It is not listed under Deleted games in Settings, because the text can be imported again. An import goes with its last entry.
- **Own Puzzles (3).** Test mode stores an imported game's puzzles with the Own Puzzles but leaves them out of every list and count. Deleting all Own Puzzles removes them too; opening the game's view makes them again.

## Limits

- The same text can be imported twice, which makes two imports.
- Lichess and Chess.com are never asked about an import. "Find where theory ended" in the game view asks the Lichess explorer only when the owner chooses it.
