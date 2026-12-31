# Woodpecker Method

Status: approved by the owner on 2026-12-26 (issue #236). Research and sources: `docs/research/woodpecker-method.md`.

## What the owner asked for

A Woodpecker training mode with the method of *The Woodpecker Method* (Axel Smith and Hans Tikkanen, Quality Chess, 2018) and with Lichess puzzles in place of the book's exercises: solve one fixed set, then solve the same set again in cycles, each faster than the last, until a whole cycle fits in one day.

## Owner decisions

1. **Lichess puzzles, the book's method (2026-12-26).** The book's own exercises are dropped. This replaces the earlier decisions about the book's 984 exercises and its easy and intermediate levels.
2. **A stand-alone feature under Training (2026-12-25).** Woodpecker has its own card and sub-menu entry, after Tactical recognition, at `#/training/woodpecker`. It shares nothing with other features and nothing else affects it:
   - its attempts do not count in the Training Lists or in any other feature's progress;
   - a set keeps its puzzles when the app's rating or the library changes. Trimming the library and a backup keep them too.
3. **The ratings (2026-12-26).** The 50 points that end 200 below the level (`docs/specs/player-rating.md`): level 1650 gives 1400 to 1449, level 1500 gives 1250 to 1299. They always follow the rating and are never fixed in the code.
4. **A rating of its own (2026-12-26).** When the puzzles are too hard or too easy, the owner can change the rating for Woodpecker only. That starts a new set at cycle 1, and the old set's results stay. The page offers the new set; it never replaces a set by itself.
5. **Three sets, each with its own cycles (2026-12-26):**
   - **Mixed:** 500 puzzles from every phase of the game, balanced.
   - **Middlegame:** 500 middlegame puzzles, balanced the same way.
   - **Opening:** opening puzzles from the owner's openings only, not balanced. Since 2026-12-27 these are the openings and variations on My Openings, each with the side the owner plays (`my-openings.md`), and at most 500 puzzles taken at random, because a card can hold a much larger opening than the first two.
6. **The book's cycles, with no minimum number (2026-12-26).** See "The cycles".

A set keeps its puzzles when the cards change; a new set uses the new cards.

## The balance

A set of 500 has:

- 350 tactics: 14 for each of the 25 Motifs and Advanced themes of the Themes page;
- 95 named mates: 5 for each of the 19 mate patterns;
- 55 other mates: mate in one to four without a named pattern.

A puzzle counts for the theme it was picked for, whatever other themes it has. The rarest themes choose first. When a theme runs short, the others fill its places in turn: Lichess has no middlegame zugzwang puzzles, for example, so the Middlegame set has none. The order is shuffled once and is then the same in every cycle.

## The cycles

- **Cycle 1** takes four weeks at most. When they are over, the puzzles done so far become the set, and the next cycle can start.
- **Rest** after a cycle: at least one clear day, up to a week. Shown, not enforced.
- **Each later cycle** has the same puzzles in half the days of the cycle before, rounded up: 28, 14, 7, 4, 2, 1. Its target solving time is half of that cycle's too. A later cycle that takes longer than its target goes on; the next target is half of the days it really took.
- **The end:** the whole set solved in one day, or cycle 7.
- A day is 24 hours, counted from the cycle's first puzzle.

## Solving

- No theme, opening, rating or number of moves is shown, and there are no hints.
- A wrong move ends the puzzle: it counts as missed, the solution is shown, and the next puzzle follows. Any move that gives mate solves the puzzle.
- **Points:** one for the right first move and one for each further right move before a mistake.
- **The clock** runs only while a puzzle is open and not solved yet. Pause stops it and hides the board. A puzzle that is left before its end starts again, and the time spent on it is not counted.

## Results

For each cycle: the days, the solving time, the points, the accuracy (the share of puzzles solved) and the misses. For each theme: the accuracy in each cycle. The results of earlier sets stay with their kind.

## Average and target time

The owner asked on 2026-12-31 to see the average time so far and the time to aim for. Beside the board, for the cycle in use:

- **Average time:** the cycle's solving time divided by the puzzles done, solved and missed, because the targets count both.
- **Target time:** the cycle's target solving time divided by the set's puzzles. Cycle 1 has none. In its place the page says what cycle 2 will ask for at the present average: half of it.
- **Puzzles a day:** how many a day, today included, end the cycle within its days.

## The page

One screen, as the owner asked on 2026-12-31: the board, with every choice beside it. It is the layout of Tactical recognition (`tactical-recognition.md`) and uses the same shared part, `BoardWithChoices`.

- **Left of the board:** a box for each set, with only its name. Under the boxes: what the chosen set holds, its cycle, puzzles done and ratings, what comes next, and the method in short. **Start** stands at the foot of the column, where Tactical recognition has it; in a narrow window it stands over the boxes.
- **Right of the board:** the open puzzle with Pause and Show solution, the questions to ask before a move, and at the foot the Explorer's buttons.
- **The Explorer's buttons:** the step arrows; **New set**, which asks before it ends an unfinished set; **Flip board**, until the next puzzle; and the settings gear with Woodpecker's own rating. There is no Draw arrow button; right-drag still draws.
- **Start.** The starting position stands on the board until the owner presses Start, Continue or Start cycle, because opening a puzzle starts its clock.

As built, for the owner to change:

- **Results** take the board's place, because the tables need its width. They show the chosen set and its earlier sets. The button stands beside Start and is not there while a puzzle is open, so the position is never hidden while its clock runs.
- Choosing another set during a puzzle leaves that puzzle, which starts again later (see "Solving").
- A new set that replaces an unfinished one waits for Start.
- The next visit opens with the last set. It is remembered on this Mac, not in the database. The first time it is a set that is being solved, or else Mixed.
- The address of one set, such as `#/training/woodpecker/opening`, opens the page with that set.

## Making a set

A set needs the downloaded library, not only the starter pack, and the library must hold the set's ratings. Until then the page says what is missing.

## What Lichess cannot copy

The book has red herrings and positions without a tactic. Every Lichess puzzle has a winning solution.
