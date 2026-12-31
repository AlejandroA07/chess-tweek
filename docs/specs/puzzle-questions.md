# Puzzle layout and the questions before a move

Status: step 1 approved by the owner on 2026-12-29 and built. Step 2 follows once the owner has tried it.

Guided Reasoning showed the questions a careful player asks before a move, but only beside the owner's hardest Own Puzzles. The questions now stand beside every puzzle, and the page is gone.

## Owner decisions (2026-12-29)

1. Guided Reasoning is removed. Its questions go to every puzzle in the app.
2. Puzzles use the Explorer's layout: the information on the left, the board as tall as the window, and a box as tall as the board on the right for the questions.
3. The layout and the questions are shared parts that work beside any board.
4. The questions fold like a menu.

## The layout

- **Left:** the way back, what is being practised, whose move it is, the facts, and the result. It scrolls when it is taller than the board. The buttons and the arrows to step through the moves stay in sight at its foot.
- **Middle:** the board. An empty board keeps its place while a puzzle loads, so nothing jumps.
- **Right:** "Questions before you move", with 32 questions in six groups. Longer than the board, it scrolls inside.
- Under 1200 pixels both columns stand to the right of the board. Under 900 pixels everything is under the board, the questions last.
- Folding the box or a group never moves the board. What is folded is remembered on this computer, for every board. At first everything is open.
- In Test mode, "Show me why" plays on the board with its evaluation bar beside it. Its words and buttons are in the left column, and the questions stay on the right.
- The questions are only to read. Nothing is typed, ticked or checked.

## Where the questions are

| Screen | Questions |
| --- | --- |
| Random, Themes, Openings, Training Lists, Own Puzzles, Tactical recognition | Step 1 |
| Woodpecker, a game's Test mode | Step 1 |
| Imported positions that have a solution | Step 1. The owner asked for all puzzles; this one was not in the list they approved. |
| Explorer, Play against Stockfish | Step 2, folded to one line, since the right column is in use |
| Repertoire training | None: it is about remembering moves |
| Game Review, imported positions without a solution | None: the review shows the answers, and a position to look at has nothing to solve |

## Guided Reasoning

Nothing stored is lost. It ran the same Practice Session as Hard to Solve under Own Puzzles, and its address `#/training/thinking/guided` now opens that session.

## Code

`frontend/src/shared/ui/BoardLayout.tsx` is the layout, `ThinkingQuestions.tsx` beside it the box, and `questionGroups.ts` the questions. The Explorer and Play against Stockfish keep their own layout until step 2.
