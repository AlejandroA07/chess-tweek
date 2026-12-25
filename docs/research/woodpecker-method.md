# The Woodpecker Method: rules, material, and what an app mode needs

Researched on 2026-12-25 for issue #236: a Woodpecker training mode done as the book describes it, with quality material.

This is research, not a feature decision. The owner's choices are in `docs/specs/woodpecker-method.md`. Nothing here is legal advice.

## Sources and how far each was read

- **The book's own text.** The publisher's excerpt of *The Woodpecker Method* (Axel Smith and Hans Tikkanen, Quality Chess, 2018), [New in Chess PDF](https://www.newinchess.com/media/wysiwyg/product_pdf/7838.pdf). It holds the contents, "Woodpecker History" by Tikkanen, the General Introduction's sections on the exercises and on speed, and sample exercises and solutions. It does **not** hold the Quick Start Guide (page 5) or the Instructions (page 26), where the book gives its exact time limits per cycle.
- **Second-hand descriptions.** Albert Silver for ChessBase, [The Woodpecker Method: how to get the best of both worlds](https://en.chessbase.com/post/the-woodpecker-method-how-to-get-the-best-of-both-worlds) (2022), and Chessable's [The Woodpecker Method Explained](https://www.chess.com/blog/Chessable/the-woodpecker-method-explained-turbocharge-your-tactical-and-strategic-vision) (updated 2025), which sells the course.
- **Not readable here.** The Quality Chess blog posts on the method (the site refused the connection), and the book's Instructions section. Claims seen only in search summaries are marked as such below.

## Why it is not random puzzles

The method has two parts, and both matter.

- **The repetition.** The book aims at making simple tactics automatic, as riding a bike is. The first cycle is solved by calculating, so it is slow. Later cycles are faster as the patterns are recognised, and the last one, the whole set in a day, also trains stamina. Michael de la Maza's "Seven Circles" (*Rapid Chess Improvement*, 2002) had the same idea, and Tikkanen credits it ("Woodpecker History").
- **The set.** The book's set is chosen and ordered by hand: positions from real games, mostly simple ones, mixed motifs with no hint of what to look for (or whether there is anything), some red herrings where the obvious move fails, positions that win without a tactic or have several winning moves, and solutions checked by engine and by people.

A set from the Lichess library can copy most of the second part: real games, graded difficulty, mixed themes, quality gates, no theme shown, a fixed order. It cannot copy the red herrings or the positions without a tactic: every Lichess puzzle has a winning solution, and it starts with the opponent's move, which hints that something is on.

The evidence for the method is the authors' own account: three GM norms for Tikkanen within seven weeks in 2010. This research found no controlled study of the method itself.

## What the book says

### The material

- **1128 exercises in three levels** (book, General Introduction): Easy (222), Intermediate (762) and Advanced (144). The solutions are in separate chapters at the back. The book ends with "Sample Record Sheets" (contents).
- **Which levels to use.** The authors advise "the majority of readers not to use" the Advanced section for Woodpecker training: its positions "are really tricky and more suitable for developing your ability to calculate". For most readers, Easy and Intermediate (984 exercises) "will contain more than enough material". All 1128 are for "extremists" working towards the grandmaster title.
- **Easy first, even for strong players.** The easy exercises "reflect reality": "These simple tactics are the kind of things you need to see automatically during your games."
- **Real games, no hints.** The exercises come from real games, for example Steinitz's (sample pages). They give "no prior information about the position's evaluation or the nature of the tactical motif". Some are **red herrings**, "where the most obvious attempts backfire". In some, the position wins without the tactic, and some have several winning moves.
- **Checked solutions.** The solutions were checked by computer and by human test solvers, so they mention "variations that almost work".

### The cycles

From Tikkanen's own account of the method ("Woodpecker History"):

- Solve a set of about a thousand exercises "over whatever time period it took", checking each answer against the solutions (and an engine when a solution did not convince him).
- After the set, take a break, "ranging from a full day to over a week", with no other chess work except some playing.
- Repeat the same set, aiming "to halve the total solving time ... from that of the previous cycle".
- The end point: "Eventually I was able to solve all of the puzzles within a single day", though "not within eight hours".
- Later he settled on "repeat one set of 1000 exercises before a serious tournament".

Second-hand, not checked against the book: Chessable describes the first cycle as about **4 weeks**, then "the same set 5 to 6 more times", each halving the time "until you can complete the entire set in a single day". A Quality Chess blog post, seen only as a search summary, speaks of "up to seven cycles". The book's Instructions section is where the exact limits are. Those are the parts to check in the book itself before the spec.

### How to solve

- **Accuracy and speed together.** The book's goal is automatic pattern recognition: "a good way to develop automaticity is to solve a set of exercises repeatedly, gradually reducing the need for conscious searching". It still trains "calculation, focus, decision-making - and speed".
- **Not 100%.** "The goal is not to score 100%, especially in early cycles."
- **A light review.** "After a training session, it might be a good idea to think about why you failed certain exercises", but "don't spend too much time dwelling on it".
- **The whole line, every time.** ChessBase stresses working through "the entire solution meticulously in your mind" even when the answer is remembered.

### Criticism

- Remembering answers instead of recognising patterns is the obvious risk of repeating one set. The book answers with a large set (about 1000) and halving cycles, not tiny sets. A Lichess blog post seen only as a search summary argues that the pace "suggests ... some memorization".
- Tikkanen's results (three GM norms in seven weeks) are the authors' own account. He writes it was "not impossible" that other training would have done the same.
- ChessBase calls it "serious work and not some magic bullet".

## Material the app could use

### The book's own exercises

- **The repository is public.** No position, solution or exercise list from the book may be committed or bundled, whatever its source.
- **Positions from real games are facts, but the book's selection, order and solutions are the authors' work.** Copying the 984 positions in their order, even typed in by hand, reproduces the selection. This is a practical caution, not legal advice.
- **Owner-supplied import only.** The app could import a file the owner supplies into the local database, for the owner's own training. The file must come from a format the owner bought that permits it.
- **Known formats:**
  - Print (Quality Chess) and ebook: positions would have to be entered by hand.
  - Forward Chess: an in-app reader; no export was found.
  - Chessable courses (Part 1 tactics, Part 2 positional): one forum report says Chessable allows export only of courses you made yourself.
  - ChessTempo lists the book, but this research found no exportable set.
- **Unknown:** whether the owner owns the book in any format, and whether any format permits export. Breaking copy protection is out of the question.

### The Lichess library (CC0)

- The app already holds the Lichess puzzle library, which is in the public domain (CC0), so any selection from it can be stored and shared.
- Like the book, every Lichess puzzle comes from a real game. It has no red herrings and starts one move earlier, with the opponent's move.
- Its quality gates exist (`QUALITY_*` in `PuzzleCategoryIndex.java`: rating deviation 90 or less, popularity 80 or more, at least 200 plays). With #238 the whole library follows one rating range, and its decision 5 says Woodpecker draws from it.
- **Owner's fallback (2026-12-25, #236):** about **200 mixed tactics**, rated about **200 points below the owner's puzzle rating**.
- **Compared with the book:** 200 is about a fifth of the book's 984, so each cycle is much shorter and memorising becomes more likely. A Lichess set can be graded like the book: mostly below the owner's rating, as the Easy section is, with some at it.

## What a Woodpecker mode needs, from the rules above

- **A fixed set**, chosen once and never changed between cycles, in a fixed order.
- **Cycles:**
  - each cycle records its total solving time, its accuracy, and the puzzles missed;
  - each later cycle shows a target of half the previous cycle's time;
  - the finish rule is one of: solved in one day, a cycle limit (seven), or the owner's choice.
- **Breaks** between cycles: a day to a week, shown but not enforced.
- **Sessions:** a cycle spans many sessions, so the place in the cycle is kept, and the clock runs only while solving.
- **Checking:** each puzzle is checked when it ends, as every Puzzle in the app already is. A short list of the session's misses is shown afterwards, without dwelling on them.
- **Separate from the Training Lists.** Woodpecker attempts would distort the repetition lists, which schedule by results. Whether Woodpecker attempts also count there is a decision for the owner.

## Questions for the owner

Asked on 2026-12-25. The owner's answers, and what is still open, are in `docs/specs/woodpecker-method.md`.
