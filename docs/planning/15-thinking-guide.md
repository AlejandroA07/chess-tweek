# Thinking Guide: replacing the Grandmaster Thinking Method

Status: proposed by the owner on 2026-12-10, with decisions 1–14 recorded the same day. Part 1, the page and Opening Readiness, is on `feature/thinking-guide-opening` (`docs/dev/2026-12-10-thinking-guide-opening-readiness.md`). Part 2, keeping lines with cards 2 and 3, is on `feature/thinking-guide-keep-lines`, built on Part 1 (`docs/dev/2026-12-10-thinking-guide-keep-lines.md`). Part 3, Conversion and Endgame, is on `feature/thinking-guide-endgame`, built on Part 2 (`docs/dev/2026-12-10-thinking-guide-endgame.md`). Part 4, retiring the old course backend, is on `feature/thinking-guide-course-cleanup`, built on Part 3 (`docs/dev/2026-12-10-thinking-guide-course-cleanup.md`).

## What the owner asked for

- Rename the **Grandmaster Thinking Method** to **Thinking Guide**.
- Remove from its page the "The move routine / Five questions before you commit" box, the "Guided training" shortcut card ("2 of 4 lessons completed", "Continue lesson"), and Module 1, **Repeatable Move Routine**, with its four lessons.
- Instead of a written routine, show the questions from Guided Reasoning (`frontend/src/guidedReasoningQuestions.ts`) **beside the board, always**.
- The modules become **cards**. **Opening Readiness** is the first.
- Each card's screen: the **board in the middle**, the **questions on the right**, and on the **left** the card's title (for example "Active Middlegame Play") with guiding text under it on what to think about.
- **Opening Readiness**: a game against Stockfish from the starting position, with the owner playing the London System as White or the Caro-Kann Defense as Black. Stockfish plays its **best move**. The game stops when the owner **castles**, with a cap on the number of moves to castle, so the card trains getting the opening going and the king safe, not starting an attack.
- In Opening Readiness the owner can **go back and play other moves**.
- Stockfish says when a move is **wrong or weak** and **suggests the best move**.
- Later cards **continue the games** finished in the card before: the second for about **5 moves**, and the others pick up from there.

## Owner decisions (2026-12-10)

1. **Four cards**, each continuing from games finished in the card before it (decision 13 settled the last card):
   1. **Opening Readiness**: from the starting position until the owner castles.
   2. **Active Middlegame Play**: 5 more owner moves.
   3. **Calculation, Attack and Defense, and Plans**: the old planned modules Calculation Discipline, Attack and Defense, and Plans and Pawn Structures in one card.
   4. **Conversion and Endgame**: played out to the end.
2. In Opening Readiness the owner has **10 moves** to castle. A line where the owner has made 10 moves without castling ends there, and the card says so.
3. The owner **only chooses the side**: White (London System) or Black (Caro-Kann Defense). The app does not check that the moves follow the opening; Stockfish's verdicts still flag weak moves.
4. The **old lessons are removed**: the four lessons, their 12 board exercises, the "n of 12 lessons completed" status, and the "Continue lesson" card. The exercises' Lichess Puzzles stay in the Training Lists and their attempts are kept.
5. Stockfish always plays its best move (never Lichess Masters or most played moves), because the owner asked for the best moves against them.
6. Every owner move is judged at once with the Game Review labels (Inaccuracy, Mistake, Blunder), and a move that is not Stockfish's choice names the better move, with an arrow and "Take back and play it".
7. Every move is kept as a branch: stepping back to any earlier position and playing another move starts a new line, as in the playthrough with Stockfish.
8. The questions are the Guided Reasoning questions, shared from one source so both pages stay the same. Six questions from the old course's lessons that the list lacked are added to it, on both pages (decision 14).
9. Card 3 lasts **10 owner moves** (owner decision, 2026-12-10).
10. *(Superseded by decision 13.)* Card 4 was first to end on a clear win or loss (+3.00 or −3.00 from the owner's side, or a forced mate) or when the endgame starts, with no draw rule. The endgame is the Game Review's rule (`GamePhases`): no queens left and at most 20 points of non-pawn material on the board, which each judged move already reports as its phase.
11. An ended line is kept for the next card with a **button** ("Keep for Active Middlegame Play", and so on), not automatically (owner decision, 2026-12-10).
12. *(Superseded by decision 13.)* A fifth card, Endgame, was to continue from card 4 lines that reached the endgame and be played out.
13. Cards 4 and 5 are **one card, Conversion and Endgame** (owner decision, 2026-12-10). It starts from a kept card 3 line and is **played out**: until checkmate, stalemate, or a draw by the rules (threefold repetition, the 50-move rule, or insufficient material). A clear-win stop would cut off the conversion and the endgame the card trains, so there is none.
14. The old course and its research stay in the guide (owner decision, 2026-12-10). The lessons' questions that Guided Reasoning lacked are added to the shared questions: answering a threat with an active move, an improving move when nothing forcing works, the opponent's counter-attack on something more valuable, whether the follow-up survives the best reply, whether the move opens a line to the king or queen, and a last look before committing. Each card's guiding text carries the research's rules of thumb from `docs/gm-igor-system.md` in original words: finish the opening's jobs before attacking and trade only with a reason (card 1); improve the least active piece, go forward, occupy the centre, restrict the opponent (card 2); card 3 in three headed parts named after the old modules, Calculation Discipline, Attack and Defense (outnumber the defenders, a counter-threat before passive defence), and Plans and Pawn Structures; card 4 in two parts, Conversion and Endgame.

## What already exists and is reused

| Existing piece | Where | Reuse |
|---|---|---|
| Judging the owner's move and Stockfish's reply, with labels, the better move, and the evaluation | `POST /api/study/playthrough/move` and `/reply` (`PlaythroughController`, `MoveJudge`) with `theory: false`, so the reply is always Stockfish's best move | Every card's play |
| Branches, stepping, and take-backs | `frontend/src/playthroughTree.ts`, `frontend/src/Playthrough.tsx` | The card's board and move record |
| Coach card for a labelled move | `CoachPanel`, `coachCardAfter` | Why a move was weak |
| Evaluation bar | `EvaluationBar` | Beside the board |
| The questions | `REASONING_QUESTIONS` in `guidedReasoningQuestions.ts`, rendered in `GuidedReasoning.tsx` | The right column, as one shared component |
| Dashboard cards | `DashboardCards` | The Thinking Guide page |

No new endpoint is needed to play a card. Saving finished games for the next card is new (Part 2).

## The page

- **Training → Thinking Guide** opens the Thinking Guide page: the page title and the four cards with `DashboardCards`, as on the other dashboards, with no introduction text. Each card has its guiding description, one status line, and one action.
- A card opens its screen in three columns on a wide window:
  - **Left**: the card's title, the guiding text (what to think about in this phase), and under it the verdict of the last move in the playthrough's wording: "… was Stockfish's choice", "… is fine" with the better move for a small loss, or the label with Stockfish's better move and its arrow, "Take back and play it", and the coach card's reason.
  - **Middle**: the evaluation bar and the board, with stepping (start, back, forward, end), Flip board, and the move record under it, which marks labelled moves and lists other moves already tried from the shown position.
  - **Right**: the questions, about as tall as the board, as in Guided Reasoning.
  - On narrower windows the columns stack: left, board, questions.
- The Training sub-menu, the Training Dashboard card, and the main Dashboard's Training card description say "Thinking Guide". With the lessons gone, the main Dashboard's Training status line, which counted completed lessons, shows the Openings Puzzles progress instead.

## The cards

### 1. Opening Readiness

- Guiding text: ask what Stockfish's last move changed; finish the opening's jobs (develop, take the centre, castle, connect the rooks) before attacking; trade only with a reason; do not move a piece twice or grab pawns before the king is safe.
- Before the game the owner chooses **White (London System)** or **Black (Caro-Kann Defense)**. As Black, Stockfish moves first.
- The line ends when the owner **castles** ("You castled on move n: the opening's job is done"), when the owner has made **10 moves without castling** ("10 moves without castling: the king is still in the centre. Go back and find a faster way."), or on checkmate or stalemate.
- An ended line can still be stepped back from to try other moves.

### 2. Active Middlegame Play

- Guiding text: improve your least active piece, go forward, occupy the centre, restrict your opponent's pieces, put the rooks on open files, and stop your opponent's next idea.
- Starts from the final position of an Opening Readiness line the owner kept (castled). The owner plays **5 moves**, then the line ends.

### 3. Calculation, Attack and Defense, and Plans

- Guiding text in three parts named after the old modules. Calculation Discipline: list every forcing move for both sides, calculate two or three candidates through the most forcing reply, stop at a quiet position you can judge. Attack and Defense: attack with more pieces than can defend, open lines toward the enemy king, look for a counter-threat before passive defence. Plans and Pawn Structures: let the centre decide, prepare your structure's pawn break, target weaknesses pawns cannot defend.
- Starts from a kept Active Middlegame Play line. The owner plays **10 moves**, then the line ends (decision 9).

### 4. Conversion and Endgame

- Guiding text in two parts. Conversion: when ahead, trade pieces, not pawns, and remove counterplay before you push; when behind, keep pieces and make trouble; before each trade, ask which endgame it leads to. Endgame: activate the king; create and push passed pawns; put rooks behind passed pawns; count the moves in a pawn race and know the opposition.
- Starts from a kept card 3 line. Played out until checkmate, stalemate, or a draw by the rules (decision 13). The server reports only checkmate and stalemate today; the draw rules are read on the page from the line (repetition), the position's move counter (50 moves), and the pieces left (insufficient material).

## Parts

1. **Part 1, the page and Opening Readiness** (frontend only): the rename, the removed routine box, shortcut, and modules, the Thinking Guide cards page, and the Opening Readiness screen with the three columns, the side choice, Stockfish's best replies, the verdicts, branches, and the castling end with the 10-move cap. Nothing is saved yet. Cards 2–4 are shown with "Comes after Opening Readiness is saved", and the Training Dashboard status line says "Start with Opening Readiness" until Part 2. The old course frontend (lessons, exercises, the course progress status lines) is removed; the old `#/training/lessons/…` links open the Thinking Guide.
2. **Part 2, keeping lines, Active Middlegame Play, and Calculation, Attack and Defense, and Plans** (backend and frontend): an ended line can be kept for the next card with a button ("Keep for Active Middlegame Play", decision 11); kept lines are stored per card (migration V41); cards 2 and 3 list the lines kept from the card before and start from one; a kept line can be removed after a confirmation; status lines count kept lines per card. Card 3's rule is only a move count, so it came with card 2.
3. **Part 3, Conversion and Endgame**, played out by decision 13, with the draw rules read on the page.
4. **Part 4, retiring the old course backend**: `GuidedCourseController`, the course content, the course progress store, and its tables in a new migration. Method Puzzle attempts in the Training Lists are kept.

## Open questions for later parts

None. Part 2 built the proposal for removing a kept line: "Remove…" with an inline confirmation.
