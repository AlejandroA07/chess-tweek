# Chess Tweek Training

Chess Tweek organizes reusable chess material separately from the authored methods and sessions that use it. These terms keep pattern practice and the training modes interoperable.

## Language

**Puzzle Library**:
The single canonical local catalog of reusable puzzles available through controlled training interfaces to every method and practice mode. A source Puzzle is stored once and referenced everywhere else.
_Avoid_: Course puzzle database, method library

**Puzzle**:
An immutable chess position and validated solution line with provenance, rating, and classification metadata. It contains no method-specific teaching text.
_Avoid_: Exercise, lesson position

**Normal Puzzle**:
A Puzzle imported from the canonical Lichess Puzzle Library and trained through Random, By Category, families, or the Normal Puzzles repetition dashboard.
_Avoid_: Course puzzle, copied puzzle

**Own Puzzle**:
A game-derived Puzzle created from the owner's play that retains its relationship to the source game and remains separate from normal Puzzle Library practice.
_Avoid_: My Puzzle, report puzzle

**Test mode**:
A run through one game's Own Puzzles in move order, in which the game plays itself between them. Solving all of them without Show solution gives the game the Puzzles solved tag.
_Avoid_: Exam, Practice Session

**Import**:
PGN or FEN text the owner pasted on the Imported page, stored under a title of theirs with the games and positions it held. Nothing in it appears on any other page.
_Avoid_: Retrieval (games from Lichess or Chess.com), study, library import

**Package**:
The positions of one Import, played or looked at one after the other in the order they were pasted.
_Avoid_: Course, Training List

**Side line**:
A variation in brackets in a saved Lichess study: another move at some point of a chapter, with the moves that follow. It is attached to the position it leaves and to every position after it.
_Avoid_: Branch, sub-variation

**Explorer**:
The board in Practice for any position: from the start, an opening or the owner's games. It holds an untimed game, in which the owner moves both sides or plays against Lichess and Stockfish replies, with Stockfish's verdict on each move when it is switched on. Called Guided Game until 2026-12-24, a name the code keeps, and Practice positions until 2026-12-28.
_Avoid_: Guided Game, Practice positions (in the interface), Play a game

**Play against Stockfish**:
A clean game against Stockfish at a chosen rating, with only the board and, when it is switched on, the owner's timer. Called Play a game until 2026-12-28 and Play Stockfish until 2026-12-29.
_Avoid_: Play Stockfish, Guided Game, live game

**Bot Game**:
A finished Play against Stockfish game stored in Games under its own source. It counts in no Lichess or Chess.com statistic.
_Avoid_: Practice Game, engine game

**Practice Game**:
A game the owner saved in the Explorer. It is listed under Games but is not a stored game.
_Avoid_: Bot Game

**Abort**:
Leaving a Play against Stockfish game that has started. The game is not stored and is no loss, but from a losing position it ends the winning streak.
_Avoid_: Cancel, resign

**Built-in Stockfish**:
The smaller Stockfish that runs in the app's open page when the Mac has no working one.
_Avoid_: Browser engine (in the interface), cloud engine

**Beaten rating**:
A Stockfish rating at which the owner has won five games in a row.
_Avoid_: Owner's rating, level reached

**Theme**:
A canonical Lichess classification describing a puzzle's motif, phase, goal, or solution characteristic. One puzzle may have several themes.
_Avoid_: Category, pattern name

**Opening Tag**:
A canonical Lichess opening family or variation associated with a puzzle's source position. It is distinct from a tactical Theme.
_Avoid_: Opening Theme

**Puzzle Collection**:
A user-visible selection of Puzzle references organized by a Theme, Opening Tag, or another reusable training purpose.
_Avoid_: Puzzle copy, method library

**Pattern Family**:
The Puzzles of one Motif in the library that share a pattern; for Fork, the piece that forks (Knight forks, Queen forks, Rook forks, Bishop forks, Pawn forks, King forks), whatever it hits and whatever comes before it; for Pin, the pinning piece and whether the pin wins the pinned piece or holds it so it cannot take; for Skewer, the skewering piece and whether it goes through the king or another piece; for Discovered attack, the piece behind the one that moves and whether it attacks or gives check; for a named mate, another motif or an advanced theme, the Theme itself (Smothered mate, Hanging piece). Each Puzzle's full pattern (the moves before the fork, the forking piece, and what it forks) is stored as its fingerprint. Inside a family the owner can choose **groups** that are more alike: by target (Knight forks king and queen) or by exact moves (also the same moves before it). Families are derived from the Puzzles, never curated. Practice shows them as **Tactic patterns**, the page's name since 2026-12-25 (#234).
_Avoid_: Cluster, similar puzzles, motif group

**Motif**:
A tactical Theme that has Pattern Families, named by its Lichess Theme key. Fork, Pin, Skewer, Discovered attack, the other Lichess motifs, the advanced themes and each named mate have them.
_Avoid_: Pattern (the term of the removed Pattern Ladders)

**Family Package**:
A Pattern Family within one band: 200 rating points of the feature's range, counted from its lower end (`PatternFamilies.Band`). It is shown only with at least 10 Puzzles and played from the fewest pieces on the board.
_Avoid_: Ladder, rating package (the terms of the removed Pattern Ladders)

**Puzzle Level**:
The app's rating, rounded down to a multiple of 50 (`PuzzleLevel`). The rating is the one the owner set, else the best Lichess puzzle rating, else 1500 (`docs/specs/player-rating.md`). While the automatic level is on, the Puzzle library keeps the ratings from 250 below the level to 50 above it.
_Avoid_: Current rating (the last one read, which can be lower)

**Woodpecker Set**:
The fixed Puzzles of one Woodpecker kind (Mixed, Middlegame or Opening), solved in the same order in every cycle (`docs/specs/woodpecker-method.md`). It keeps its Puzzles when the Puzzle Level or the library changes, and its results count in no Training List.
_Avoid_: Collection, package

**Woodpecker Cycle**:
One pass through a Woodpecker Set, in half the days of the pass before. There are at most seven.
_Avoid_: Round, session

**Exercise**:
A training presentation that references one Puzzle and supplies context-specific instructions, hints, and explanation.
_Avoid_: Puzzle copy

**Practice Session**:
An account-scoped run through a selected category or Training List, with its own order and attempt progress.
_Avoid_: Lesson, deck

**Wrong Move**:
An attempted move that is not accepted as part of a Puzzle's solution. It is a training result shared by normal and game-derived Puzzles, not a Stockfish severity label.
_Avoid_: Miss, mistake, blunder

**Unclassified Puzzle**:
A Normal Puzzle with no completed attempt and therefore no Training List or Mastered state.
_Avoid_: New list, due puzzle

**Training List**:
A mutually exclusive performance group that the owner can choose to practice. A Puzzle has at most one active Training List within its normal or game-derived dashboard.
_Avoid_: Due queue, schedule, deck

**Hard-to-Solve List**:
The exclusive Training List for a Puzzle that receives multiple Wrong Moves in one attempt, regardless of where that attempt started.
_Avoid_: Difficult deck, blunder list

**Wrong-Moves List**:
The Training List for a Puzzle that has not yet been repeated cleanly after a one-Wrong-Move result.
_Avoid_: Mistake list, missed list

**Worth-Repeating List**:
The Training List for a correctly completed Puzzle that still requires consistently fast recognition.
_Avoid_: Slow list, review queue

**Retiring List**:
The final active repetition stage before a Puzzle becomes Mastered.
_Avoid_: Final practice deck

**Mastered List**:
The final category-performance summary for Puzzles demonstrated well enough that they no longer require active repetition, automatic movement, or a performance-training tag. The owner may optionally practice a selected Mastered category without changing those Puzzles' Mastered status.
_Avoid_: Retired list, completed deck

**Successful Repetition**:
A completion that satisfies the current Training List's advancement rule and adds one to its success counter.
_Avoid_: Attempt, lifetime solve

**Time Strike**:
A slower-than-limit, otherwise perfect Retiring attempt that counts toward demotion without erasing completed Retiring successes.
_Avoid_: Wrong Move, failure

**Solve Time**:
The elapsed time from when a Puzzle board becomes interactive until the complete solution line has been played correctly.
_Avoid_: First-move time, session duration
