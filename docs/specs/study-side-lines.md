# Study side lines

Owner decisions of 2026-12-26 for issue #239: a saved Lichess study keeps each chapter's **side lines**, not only its main line.

A side line is a variation in brackets in the study's PGN: another move at some point of the line around it, with the moves that follow. Side lines can hold side lines of their own.

## Owner decisions

1. **How much is kept.** Every side line, up to a limit for one study so the app stays fast. The limit is a safety net, well above the largest starter study. When a study goes over it, the app says so; it never drops lines silently.
2. **Where they show.** In the Explorer, and while playing on against Stockfish after a repertoire line, marked as side lines and folded under the chapter's main line until opened.
3. **Bot games.** Main lines only for now.

## Values chosen while building

The owner can change these.

- **Limit (1).** 5,000 side lines or 60,000 moves in them for one study, whichever comes first, and 20 levels of side lines inside side lines. The Studies page names how many were left out.
- **Which positions a side line is attached to.** The position it leaves and every position after it, not the moves before, which belong to the line it leaves. So at 1. d4 d5 a chapter shows both its main line and the side line that starts there with 2. c4.
- **What is read.** Each side line is replayed from the position it leaves and cut at its first illegal move, as the main line is. One with no legal move is not kept. Comments are cleaned and bounded. When a main line is cut, the side lines after the cut go with it.
- **What is listed.** At one position, up to 20 chapters, those whose main line reaches it first, and up to 50 side lines of each. When there are more, the panel says how many.
- **Playing on after a repertoire line (2).** The whole panel is folded and looks nothing up until it is opened, because the author's next moves give the answer away.
- **The Explorer (2)** shows comments and next moves, and steps through a line, main or side, on its own board (`explorer.md`, "Studies"). A side line is shown from the chapter's start.
- **Studies saved before.** They keep working with their main lines. The Studies page says which have no side lines yet and downloads them again when asked; nothing is downloaded by itself.

## Facts behind the limit

The nine starter studies as downloaded on 2026-12-26:

| Study | Side lines | Moves in them | Deepest level |
|---|---|---|---|
| Greatest Caro Kann: Living Repertoire (8Uztu7Xx) | 1,552 | 18,746 | 6 |
| Study the Caro-Kann (JgYRYH3Q) | 261 | 1,653 | 4 |
| The Mighty London System! (HM0m7zRB) | 161 | 632 | 4 |
| The six others, each | 16 to 108 | 167 to 970 | 2 to 4 |

All of them were legal and all were kept. The largest was saved in under half a second.
