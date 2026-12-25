# Woodpecker Method

Status: proposed on 2026-12-25 (issue #236). The owner made decisions 1 to 4 and will review the rest later. Nothing is built yet. Research and sources: `docs/research/woodpecker-method.md`.

## What the owner asked for

A Woodpecker training mode done properly, following *The Woodpecker Method* (Axel Smith and Hans Tikkanen, Quality Chess, 2018): solve one fixed set of exercises, then solve the same set again in cycles, each faster than the last, until a whole cycle fits in one day.

## Owner decisions

1. **The book is the design (2026-12-25).** The mode follows the method as the book gives it: its set, its cycles, its rules. Where the book's exact rules are not known yet (see "Open"), they are taken from the book before building, not invented.
2. **A stand-alone feature under Training (2026-12-25).** Woodpecker is its own Training destination, with its own card and sub-menu entry. It shares nothing with other features and nothing else affects it:
   - its attempts do not count in the Training Lists, the puzzle rating, or any other feature's progress;
   - other features' progress, resets or index rebuilds do not change a Woodpecker set;
   - this replaces #238's decision 5 for Woodpecker: a set does not follow the library's rating range once it is made, and its puzzles are kept even if the library is trimmed later.
3. **The set's size is the book's (2026-12-25).** The book's set for most readers is Easy plus Intermediate: 984 exercises, 222 easy and 762 intermediate (about 23% and 77%). The Advanced section is left out, as the book advises.
4. **Material (2026-12-25, proposed).** The owner does not own the book. A copy found online for free would be pirated and is not used. The set is built from the Lichess library, which is public domain (CC0), shaped as the book's set is (see "The set"). If the owner buys the book, it is read for its exact rules, and an import of exercises the owner enters into a file may be added later. Those exercises are only ever stored in the owner's local data, never in this public repository.

## The set (proposed)

- **Size and grading:** 984 Lichess puzzles, 222 easy and 762 intermediate, easy first, as the book orders its levels. "Easy" and "intermediate" are relative to the owner's puzzle rating when the set is made. Proposal: easy is 400 to 200 points below it, intermediate 200 below to the rating itself. The book's own level ratings are not known.
- **Quality:** the library's quality gates (`QUALITY_*` in `PuzzleCategoryIndex.java`), so each solution is clear and well tested.
- **Mixed and blind:** motifs mixed as they come, and no theme, opening or rating is shown while solving, as the book gives "no prior information".
- **Fixed:** chosen once, in a fixed order, the same in every cycle. A new set is a new start.
- **What Lichess cannot copy:** the book's red herrings and positions without a tactic. Every Lichess puzzle has a winning solution.

## The cycles (proposed, from the book's account)

- **Cycle 1** at the owner's own pace, over as many sessions as it takes.
- **A break** after each cycle, "ranging from a full day to over a week", with no other chess work. Shown, not enforced.
- **Each later cycle** aims for half the previous cycle's total solving time. The clock runs only while solving. No clock per puzzle.
- **Finished** when a whole cycle is solved within one day.
- **Per cycle,** the mode keeps the total time, the accuracy, and the puzzles missed. After a session it lists that session's misses briefly. The book advises thinking about them but not dwelling on them.
- **Solving:** each puzzle is checked when it ends. The goal is not 100%, especially in early cycles.

## Open

- **The book's exact rules,** from its Quick Start Guide (page 5) and Instructions (page 26), which the free excerpt leaves out: time limits per cycle, the number of cycles (second-hand sources say up to seven, starting with about four weeks), how to score an exercise, and the record sheets. These need the book.
- **The owner's review** of the proposed set, grading and cycle rules above.
- The screens, which are designed after the owner's review.
