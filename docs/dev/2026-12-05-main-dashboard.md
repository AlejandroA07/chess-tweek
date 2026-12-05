# Main Dashboard

Owner requests, 2026-12-05:
1. On Dashboard, a card for every navigation item except Admin, with very simple ratings: the Lichess and Chess.com Rapid ratings, each in a small box.
2. After seeing that, a tall card on the left, almost the window's height, holding the information, with the other cards beside it. The card leads with one smaller "Ratings" box holding both Rapid ratings side by side, and under it numbers such as the puzzles in the library.
3. Smaller cards, so all five fit in the window and together have the tall card's height.
4. After #116 merged: the cards as three, then two under.

## Layout

`#/dashboard` is titled "Dashboard" and centred:

- **Connected:** the "Lichess · Connected as {name}" line comes first, centred.
- **Disconnected:** the connection panel comes first.

Then `.dashboardLayout` places `DashboardSummary` on the left (17–24rem wide, at least `100dvh − 14rem` tall) and `MainDashboard` on the right, stretched to the same height. Below 1100px they stack, the summary first, with no minimum height. The old empty state ("No chess activity yet") no longer shows on Dashboard.

## Summary card

`DashboardSummary` starts with one "Ratings" box holding both Rapid ratings:

- **Lichess:** from the session account.
- **Chess.com:** the latest Rapid point from `GET /api/dashboard/rating-context?source=chesscom`, which is built from the stored Chess.com games.

Each rating is "Not rated" without a value. While disconnected, the box says "Connect Lichess to see your ratings" and nothing is requested.

Under the box, the stored numbers, one row each:

| Row | Source |
|---|---|
| Lichess puzzles imported | `requestCorpusStatus` → `stored.recordCount` ("None yet" without a snapshot): the latest verified snapshot's records. Puzzles kept from an older snapshot after an update import are not counted; an exact library total would need a new count endpoint. |
| Games stored | two `requestCatalogTotal` calls, by source: "120 (80 Lichess, 40 Chess.com)" |
| Games analyzed | `requestCatalogTotal` with `analysis: 'analyzed'` |
| Own Puzzles | `loadOverview` → `groups.total` (every kept Own Puzzle) |

Each row loads on its own: "Loading…", then the value or "Could not be loaded". A lost session from any request is reported.

Removed:
- the four Lichess speed cards;
- the four Chess.com speed cards;
- the "Open Games" links;
- `DashboardRatingContext`;
- the separate rating boxes of the first version.

## Destination cards

`MainDashboard` shows Training, Games, Reports, Puzzles, and Openings in navigation order. It uses the shared `DashboardCards` with `columns={3}` and `compact`, so the cards sit beside the summary as a row of three and a centred row of two (request 4; two across with the fifth centred until then). Below 1100px they are two across with the fifth centred.

`compact` (`data-compact`) gives the grid the full height it is given, shared out in equal rows (`grid-auto-rows: 1fr`), with a smaller gap. Each card has smaller padding, type, and action, and lays out as a column with the status line and action pushed to the bottom; it no longer uses the four shared subgrid rows. The action keeps the 44px minimum target. Measured with stubbed data in two rows (three, then two), the summary and the cards end together inside the window: at 775 of 800px (1280 wide), 875 of 900px (1440), and 1055 of 1080px (1920). Longer real status lines, or a window shorter than 800px, can push the page into a short scroll.

| Card | Opens | Source | Status line |
|---|---|---|---|
| Training | `#/training/thinking` (Training Dashboard) | `loadProgress` | "3 of 12 lessons completed" |
| Games | `#/games` | `requestCatalogTotal` with no filter | "120 stored games" |
| Reports | `#/reports` | none (no reports exist yet) | "No reports yet" |
| Puzzles | `#/puzzles` | `loadListCounts`, all lists | "1,213 puzzles completed" |
| Openings | `#/openings` | `fetchNoteIndex` | "12 positions with notes in 2 openings" |

The Grandmaster Thinking Method shortcut is gone from Dashboard; the course stays in the Training sub-menu and on the Training Dashboard. `TrainingShortcut` keeps only `TrainingShortcutCard`, which the course page uses.

## Shared cards

`DashboardCards` builds each column from two grid tracks, so a short last row sits centred:

- **Three across:** five cards fill a row of three, then two centred.
- **Two across:** a lone last card is centred. This also applies below 1100px, for example to the Openings Dashboard's third card.

The centring rules are scoped by window width, so the narrow one-column layout never inherits them. The new optional `columns={2}` keeps two across whatever the number of cards.

## Fix found in the browser

In the first version, the ratings and the cards were siblings keyed by the same account id. React warned about the duplicate key and left the ratings on screen after the session was lost. Sibling keys are now distinct (`{id}:summary`). The connected App test fails on a duplicate-key warning; it was confirmed to fail without the fix and pass with it.

## Review fixes

- **Touch targets:** the compact "Open" action keeps the 44px minimum target. A tighter gap inside compact cards makes up the height.
- **Heading order:** the cards have their own visually hidden "Destinations" heading, so they no longer sit under "Ratings" in the heading outline.
- **Puzzle count label:** "Puzzles in the library" is now "Lichess puzzles imported", because the number is the latest snapshot's record count, not every puzzle stored.
- **Shared card loading:** `settleCardStatus` in `DashboardCards` is the one place a card's request becomes loading, a sentence, or a failure. The Main, Games, and Openings dashboards use it.
- **Latest rating:** `latestRating(context, speed)` in `ratingContext.ts` reads the newest stored rating.
- **Removed, then restored:** the five-cards-three-across rule had no user after the review, so it was removed; request 4 brought it back for the Dashboard (`columns={3}`).

## Checks

| Check | Result |
|---|---|
| Tests | Pass: Rapid only in one Ratings box; Not rated and Not imported yet; one failed number; a lost session; nothing requested while disconnected; each card's status line; the App's summary and five cards two across, card links, and the course reached through the Training sub-menu. |
| Browser | With a stubbed connected session in the test browser only, at 1440 and 1920px: the summary card on the left at almost the window's height, the Ratings box with both ratings, the four numbers, and the cards two across with Openings centred. |
