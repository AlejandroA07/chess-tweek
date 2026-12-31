# Tactical recognition

Status: decided by the owner on 2026-12-31, after using the page while it was named Tactic patterns. It replaces the families, groups and packages of `pattern-families.md`, which keeps the findings behind the pattern of each tactic. Work still to do is in GitHub issues.

## What the owner asked for

A list of 25,000 queen forks does not feel like something to solve, and it began with hundreds of nearly empty boards. The owner wants short sets, at random, that get harder to read: more pieces on the board and more moves to find. Every tactic should be chosen by the piece that acts in it.

## Owner decisions (2026-12-31)

1. **Name:** Tactical recognition. The address is `#/training/tactical-recognition`; every older address opens it.
2. **Two choices for each tactic,** and Rating. Both start on **Mixed**. They replace How alike and Group.
3. **Sets of 20,** drawn at random from the puzzles the owner has not had yet, in one of three **orders**: Easiest first, by rating; Fewest pieces first, with three clear boards, then eleven middlegames, then six crowded boards with more moves to find; or Random. The page opens with Fewest pieces first the first time. A rating on the edge of two steps, such as 1450, is in the higher one.
4. **What can be chosen is for the chosen rating step only.** Ratings are chosen in steps of 50, such as 1400–1450, or all together, which gives the order by rating something to rise through. Each box takes half of the column, and the number of puzzles left after that choice stands beside it, next to the board.
5. **The Explorer's buttons:** the step arrows, a new set, flip board, and a settings gear with the rating this page follows (`player-rating.md`). There is no Draw arrow button; right-drag still draws.
6. **These left the page** and stay in Puzzles, under Themes: kingside and queenside attack, exposed king, zugzwang, advanced pawn, discovered check, and the named mates. Several pieces share the work in them, or the piece is always the same.

## The choices

| Tactic | First choice | Second choice |
|---|---|---|
| Fork | Piece that forks | None |
| Pin | Piece that pins | Takes the piece, or holds it |
| Skewer | Piece that skewers | Through the king, or through another piece |
| Discovered attack | Piece whose line opens | Gives check, or attacks a piece |
| Double check | Piece that moves | None |
| Sacrifice | Piece you give up | Leads to mate, or wins something back |
| Attraction | Piece you offer | Piece you lure |
| Deflection | Piece you pull away | Piece you do it with |
| Capturing the defender | Defender you take | Piece that takes it |
| Interference | Piece whose line you block | Piece that steps in |
| Clearance | Piece that uses the open line | Piece that moves away |
| Hanging piece | Piece you can take | Piece that takes it |
| Trapped piece | Piece that is trapped | Piece that traps it |
| Intermezzo | Piece that plays the in-between move | With check, or by taking |
| Quiet move | Piece that moves | Leads to mate, or does not |
| Defensive move | Piece that defends | Answers a check, or a quiet move |
| X-ray attack, Collinear move, Attacking f2 or f7 | Piece that acts | None |

`TacticChoices` reads both from the pattern that is stored for each puzzle, so nothing is downloaded or analysed again. A discovered attack that is a double check counts as giving check. In Double check, a pawn that promotes counts as a pawn, since a queen can never give double check by moving. The few in-between moves that neither check nor take are only in Mixed.

Some pieces are missing because they cannot play that part: only a queen, rook or bishop can pin, skewer, open a line or attack through a piece, because those need a line. On 2026-12-31 a separate check of up to 6,000 of the owner's puzzles for each tactic found every piece in its place, except for those promotions.

A tactic or choice needs at least 10 puzzles at the rating. One with fewer is shown, but cannot be chosen; a tactic with fewer is left out of the list.

## A set

- **Parts** of a set with the fewest pieces first (`TacticSetPicker`): puzzles 1 to 3 have at most 12 pieces; 4 to 14 have 13 to 18; 15 to 20 have 19 or more pieces and at least three moves to find. Where a part runs short, the nearest other puzzles fill it. A smaller set keeps the same proportions, and a choice with 20 puzzles or fewer is one set.
- **Not had yet** means no attempt on the puzzle anywhere in the app. After those come the puzzles whose last attempt is oldest. Mastered puzzles are left out.
- **Each choice has its own present set for each order,** kept for the account with its number. It goes on where the owner stopped, also after a restart of the app. A puzzle counts as played once it is started, so one that is left unfinished is skipped.
- **At the end** the page says how many were solved without a wrong move, a hint or Show solution, and offers a new set. Sets have no number on the page (owner decision, 2026-12-31). **New set** leaves the present one after a question.
- **A new rating level** keeps the sets of the steps that stay, and those of all ratings together. The sets of steps that disappear are forgotten, and Settings says how many before it happens.
- Attempts are ordinary Puzzle attempts, so they update the Training Lists.

## The page

One screen with the board on it at once (owner decision, 2026-12-30). `BoardWithChoices` in `frontend/src/shared/ui/BoardLayout.tsx` is the shared layout.

- **Left of the board:** Tactic, a list with a search; its choices; Rating; Order; what the tactic is; and how far the set is. **Start** is at the foot of this column, next to the board (owner decision, 2026-12-31). In a narrow window it stands over the choices.
- **Right of the board:** the puzzle's rating and number of moves; the side to move; a small **Hint** button with the place in the set, such as "7 of 20", and **Cancel**, which leaves the set after a question and waits for Start with a new one; the questions to ask before a move; and the buttons. Pressing Hint again in the same position shows the solution, so there is no button for that (owner decisions, 2026-12-31).
- **Start.** The starting position stands on the board until the owner presses **Start**. Starting counts a puzzle as played, so opening the page or looking through the tactics starts none.
- **Moves count only from the present position.** A move tried at an earlier position is not sent: the board returns to the present position and says so (`latestOnly` in `frontend/src/shared/chess/ChessBoard.tsx`, on every board where the server checks moves). A wrong move is named, so the owner sees which move was checked.
- **The next visit** opens with the last choice, remembered on this Mac. The first time it is every fork at the owner's rating.
- **Flip board** turns the board until the next puzzle, so no puzzle starts upside down.
- Another choice during a puzzle leaves that puzzle, and Start stands ready for the new choice.

## Acceptance

- Every puzzle of a set has the chosen tactic, choices and rating, and passes the library's filter.
- A set has no puzzle twice, and no puzzle had before while enough new ones are left.
- A choice that cannot be made has fewer than 10 puzzles at the rating with the present other choice, and says so.
- The puzzles are rebuilt after every import, never on a request.

## Maybe later

- A mixed mode that does not say which tactic to look for. Not decided.
