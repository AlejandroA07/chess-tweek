# No account needed

Owner decisions of 2026-12-25 for issue #244: Chess Tweek works fully with only its local account. Lichess and Chess.com are optional sources of games and statistics.

## Owner decisions

1. There is **one** local account, not several profiles.
2. Importing games from a PGN file is its own issue, #250.
3. A part that only Lichess can provide is **shown with a short "needs Lichess" note**, not hidden.

## Rules

1. **Pages wait for the local account, never for Lichess.** While it opens, a page says "Opening your data…". When it cannot be read, the page says "Your data could not be opened" and offers Try again, which loads the page again. Connecting an account is never the answer to either.
2. **The note** is the shared line of `platform-upgrade.md` decision 22, "Needs Lichess. Connect it in Settings." It stands only where the missing part would be; the rest of the page works.
3. **Fallbacks.** With Autoreplay on, Stockfish replies in the Explorer, and the page says so (`explorer.md`, "The switches"). Repertoire training plays the saved replies in random order; the most common order needs Lichess. The Masters explorer, studying a variation, playthroughs and "Left theory" ask Lichess without a login. Repertoire coverage has no fallback: its target counts games of Lichess Rapid players, and Masters numbers would mean something else.
4. **Settings** shows Your account first, then Your rating (`player-rating.md`), then Lichess and Chess.com, each marked as an optional linked account.

## Features without a linked account

Every page was opened on 2026-12-25 in the running app with an empty database, and moves were played in Practice positions and a studied variation. The Puzzle download, adding a study and getting Chess.com games were not run then; their rows come from the code.

| Area | Feature | Without Lichess and Chess.com |
|---|---|---|
| Dashboard | Summary and cards | Works; ratings show "Not rated" until rated games are stored |
| Training | Play Stockfish | Works |
| Training | Explorer (named Practice positions then) | Works; Stockfish replies, and the list of most played moves needs Lichess |
| Training | Guided Reasoning, Openings Puzzles, Tactic patterns | Works, from Own Puzzles and the Puzzle download |
| Games | Lists, review, analysis, Test mode, saved playthroughs | Works for every stored game, such as Bot Games |
| Puzzles | All | Works, from the Puzzle download and Own Puzzles |
| Openings | Masters explorer, my games, notes, studies, studying a variation | Works; Masters and studies need the internet |
| Openings | Lichess players' games in the explorer | Needs Lichess |
| Openings | Repertoires and their training | Works; the most common reply order, coverage and the Lichess games beside the board need Lichess |
| Settings | Getting Lichess games | Needs Lichess |
| Settings | Getting Chess.com games | Needs a Chess.com username, without a login |
| Settings | Stockfish, backups, Puzzle download | Works |
