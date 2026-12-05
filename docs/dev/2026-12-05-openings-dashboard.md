# Openings Dashboard

Owner request, 2026-12-05: the same dashboard for Openings as for Training, Games, and Puzzles, with three cards: the explorer, My Openings, and studies. Asked what My Openings should hold, the owner chose the positions with notes (not the Puzzles "My Openings" list of favourite families, and not a new page of openings from the owner's games).

Stacked on `feature/puzzles-dashboard`, which changes the same dashboard code in `App`.

## Pages

| Hash | Page title | Content |
|---|---|---|
| `#/openings` | Openings Dashboard | `OpeningsDashboard`: Explorer, My Openings, and Studies cards. Rendered without a connection too, like the other dashboards. |
| `#/openings/explore[...]` | Explorer | The existing explorer board, unchanged; "Back to Openings" opens the dashboard. |
| `#/openings/mine` | My Openings | `OpeningNotes`: the old home page's "Positions with notes", without its intro card, heading, or introduction. With no notes it links to the Explorer. |
| `#/openings/studies` | Studies | The existing `StudySourcesPanel`, without its heading and introduction. Focus after a batch or a removal moves to the panel. |

`openingsPage(hash)` names the three non-explorer pages. The Openings sub-menu is `OPENINGS_SECTIONS` (Openings Dashboard, Explorer, My Openings, Studies); every explorer position marks Explorer. "Study this variation" and saved playthroughs keep the Openings title and mark no entry. The "Studies at this position" empty state now links to the Studies page.

The old introductions moved into the card descriptions: the starter notes for the London System and the Caro-Kann Defense, and that studies are downloaded only when added or refreshed, kept on this computer, and belong to their authors.

## Status lines

| Card | Source | Wording |
|---|---|---|
| Explorer | none (the explorer saves nothing of its own) | "Masters, Lichess, and your own games" |
| My Openings | `fetchNoteIndex` (`GET /api/explorer/notes/index`) | "3 positions with notes in 2 openings" / "No notes yet" |
| Studies | `fetchSources` (`GET /api/study/sources`) | "1 of 20 studies saved" / "No studies saved yet" |

A failed request marks only its card "Could not be loaded"; a lost session from either request is reported. No backend change.

## Shared cards

`DashboardCards` now puts any number of cards that comes in threes three across (it was six or more), so the three Openings cards fill one row instead of leaving one card alone. Training (four cards) stays two across; Games and Puzzles (six) stay three across.

## Checks

| Check | Result |
|---|---|
| Tests | Pass: the three cards, links, three columns, and status lines; disconnected without requests; one failed request marks only its card and reports the lost session; page parsing and wordings; My Openings without a heading and its empty state; App titles, centring, sub-menu order, and the current entry for each page, including an explorer position. |
| Browser | Checked at 1440px while disconnected: centred title and one row of three cards. |
