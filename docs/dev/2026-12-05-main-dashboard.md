# Main Dashboard

Owner request, 2026-12-05: on Dashboard, a card for every navigation item except Admin, and very simple ratings: Lichess with its Rapid rating, and beside it Chess.com with only its Rapid rating, each in a small box.

## Layout

`#/dashboard` is titled "Dashboard" and centred like the other dashboards.

- **Connected:** the "Lichess · Connected as {name}" line (now centred), then `DashboardRatings`, then `MainDashboard`.
- **Disconnected:** the connection panel, then `MainDashboard` with "Connect Lichess to see your progress" on each card.

The old empty state ("No chess activity yet") no longer shows on Dashboard.

## Ratings

`DashboardRatings` shows two small boxes side by side:

- **Lichess:** the Rapid rating from the session account.
- **Chess.com:** the latest Rapid point from `GET /api/dashboard/rating-context?source=chesscom`, which is built from the stored Chess.com games. It shows "Loading…" while loading, "Could not be loaded" on failure, and "Not rated" without a rating.

A lost session is reported. The four Lichess speed cards, the four Chess.com speed cards, the "Open Games" links, and `DashboardRatingContext` are removed.

## Cards

`MainDashboard` shows Training, Games, Reports, Puzzles, and Openings, in navigation order. It reuses the shared `DashboardCards` and the existing wording helpers.

| Card | Opens | Source | Status line |
|---|---|---|---|
| Training | `#/training/thinking` (Training Dashboard) | `loadProgress` | "3 of 12 lessons completed" |
| Games | `#/games` | `requestCatalogTotal` with no filter | "120 stored games" (`gameCountText`) |
| Reports | `#/reports` | none (no reports exist yet) | "No reports yet" |
| Puzzles | `#/puzzles` | `loadListCounts`, all lists | "1,213 puzzles completed" (`completedText`) |
| Openings | `#/openings` | `fetchNoteIndex` | "12 positions with notes in 2 openings" (`notesText`) |

The Grandmaster Thinking Method shortcut is gone from Dashboard. The course stays in the Training sub-menu and on the Training Dashboard. `TrainingShortcut` keeps only `TrainingShortcutCard`, which the course page uses.

## Shared cards

`DashboardCards` now builds each column from two grid tracks, so a short last row sits centred:

- **Five cards** (`data-columns` 3, for any count leaving two in the last row of three): a row of three, then two centred.
- **Below 1100px:** two across, with a lone last card centred, which also applies to the Openings Dashboard's third card.
- **Narrow windows:** one column.

The centring rules are scoped by window width, so the narrow one-column layout never inherits them.

## Review fix found in the browser

The ratings and the cards were siblings keyed by the same account id. React warned about the duplicate key and left the rating boxes on screen after the session was lost. The ratings now use `{id}:ratings`. The connected App test fails on a duplicate-key warning; it was confirmed to fail without the fix and pass with it.

## Checks

| Check | Result |
|---|---|
| Tests | Pass: Rapid only for both sites, Not rated, Chess.com failure, and a lost session; each card's status line, no requests while disconnected, and one failed card; the App's centred Dashboard with five cards three across, card links, and the course reached through the Training sub-menu. |
| Browser | Checked at 1440px. Disconnected: three cards, then two centred. Connected, with a stubbed session in the test browser only: the two rating boxes centred above the cards. |
