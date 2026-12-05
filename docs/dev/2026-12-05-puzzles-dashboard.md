# Puzzles Dashboard

Owner request, 2026-12-05: the same dashboard for each area, after Training and Games (`2026-12-05-dashboards.md`). Puzzles is the third.

## What changed

- `#/puzzles` renders `PuzzlesDashboard`, built on the shared `DashboardCards`: six cards, three across (Random, Themes, Openings, Pattern ladders, Repetition, Own Puzzles), each with a title, a description, a status line, and the same "Open" action. The old module cards, the eyebrow, the "Puzzle training" heading, and the introduction are gone.
- `App` titles the page "Puzzles Dashboard" and centres it like the other dashboards. The sub-menu entry is "Puzzles Dashboard", so no two navigation links share the name "Dashboard".
- The dashboard renders without a connection, like Training and Games: every status line reads "Connect Lichess to train puzzles" and nothing is requested. Every other Puzzles screen still shows the connection panel.
- The Own Puzzles card no longer has the "New Own Puzzles" shortcut, because every dashboard card has one action. New Own Puzzles is the first card on the Own Puzzles dashboard.

## Status lines

| Card | Source | Wording |
|---|---|---|
| Random | `loadListCounts` (`GET /api/training/puzzles/repetition`), all five lists | "1,213 puzzles completed" / "No puzzles completed yet" |
| Themes | the categories `PuzzleTraining` already loads, `theme` kind without `HIDDEN_THEMES` | "65 themes" |
| Openings | the same categories, `opening-family` kind | "120 opening families" |
| Pattern ladders | `loadLadderPatterns` | "48 patterns" |
| Repetition | the same list counts: active lists, then Mastered | "1,210 puzzles to repeat; 3 Mastered" / "No puzzles to repeat" |
| Own Puzzles | `loadOverview` (`GET /api/training/own-puzzles`) | "4 new Own Puzzles" / "No new Own Puzzles" |

Random counts every list because a puzzle's first completed attempt places it in exactly one Training List. Each request settles its own cards: a failure shows "Could not be loaded" on those cards only, and a lost session is reported through `reportSessionFailure`. No backend change.

## Checks

| Check | Result |
|---|---|
| Tests | Pass: the six cards, their order, links, and three columns; each status line from its request; disconnected, checking, and unavailable lines without requests; one failed request marks only its card and reports the lost session; the empty wordings; the page title, centring, and sub-menu names in `App`. |
