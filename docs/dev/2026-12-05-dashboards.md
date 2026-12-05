# Training and Games dashboards

Owner requests, 2026-12-05: a dashboard for each area with no introduction text, starting with Training and Games; games fetched only on Admin; the earlier Games filter back.

## Shared dashboard cards

`DashboardCards` (with `DashboardCards.module.css`) renders a dashboard: two cards across, or three across when the number of cards is a multiple of three (`data-columns`; two again below 1100px, one below 560px), each spanning four subgrid rows (title, description, status, action) so a row's cards are the same height and line up. Padding, gaps, and type grow with the window through `clamp()`. The status line is a `CardStatus` (`loading`, `ready` with a sentence, `failed`), or null while disconnected, when the dashboard's `disconnectedText` shows. `App` sets `data-centered` on the page title and the workspace stack for a dashboard (centred title and cards) and gives dashboards the wide workspace.

## Training Dashboard

The Thinking Practice home (`#/training/thinking`) is the Training Dashboard, titled "Training Dashboard". The Training header link opens it, and the sub-menu lists Dashboard, Guided Game, Guided Reasoning, Puzzle Loop, then the Grandmaster Thinking Method course (`#/training`). `useDashboardStatus` (`trainingDashboardStatus.ts`) reads saved games, the Puzzle Loop overview, and course progress only while connected; Guided Reasoning reuses the catalog and progress Thinking Practice already loads.

## Games Dashboard and lists

`gameLists.ts` defines the five lists (key, title, route, card text, baseline filters, count noun). `#/games` is the Games Dashboard (`GamesDashboard`), whose status lines are each list's total from `requestCatalogTotal` (a one-game page) and the number of saved playthroughs. `#/games/{all,lichess,chesscom,analyzed,favorites}` render `GamesLibrary` with the list's key; its filters start at the list's baseline, Clear filters returns there, and the baseline is never counted as an active filter. `GamesLibrary` no longer has a heading or the Get Games buttons. A Game Review whose session has ended still shows the library's connection prompt.

## Favorite Games and Saved Playthroughs

`GET /api/games` accepts `favorite=true` (any other value is `invalid_catalog_filter`, checked before the session is opened). It sets `GameCatalogQuery.favoritesOnly`, which `JdbcGameCatalog` turns into an `EXISTS` on `game_review_favorite` for the row's own account, source, and game, so it combines with every other filter, the count, and paging. The Favorite Games list's baseline is `favorite: true`; `activeFilterCount` counts it, so the baseline subtraction keeps it from showing as "on".

Saved playthroughs moved from the Games page to `#/games/playthroughs` (`SavedPlaythroughsPanel`, now without its heading and introduction; after a delete, focus moves to the panel). A saved playthrough's "Back to Saved Playthroughs", "End playthrough", and the playthrough's "This line is saved in Saved Playthroughs" link go there.

## Review fixes

- Guided Game, Guided Reasoning, and Puzzle Loop lost their introduction; `App` titles them through `THINKING_TITLES`.
- `connectedStatus` gives a card "Loading…" while the connection is checked and "Could not be loaded" when the session service is unavailable; the "Connect Lichess" line is only for a disconnected account. Status lines are no longer live regions, so a dashboard does not announce every count on load.
- The sub-menu entries are "Training Dashboard" and "Games Dashboard", so no two navigation links share the name "Dashboard" with different targets.
- Each list has its own empty state (`GameList.empty`). On Favorite Games, a saved unstar removes the card, lowers the total, and moves the next page's offset back by one.
- The filter keeps a visually hidden status ("No filters on", "{n} filters on") so filter changes are announced.
- `GamesDashboard` settles every request through one helper; the centred workspace sets its own width.

## Admin Get games

`AdminGames` is the first Admin section: Get Lichess Games and Get Chess.com Games open the existing `GameRetrievalPanel` drawer, and focus returns to the button that opened it. The panel's "Add your chess.com username on Admin" link closes it.

## Filter

`GameCatalogFilters` and its styles are back to the version before the three-band style (`Filter` disclosure, `Analyzed only`, fields in one panel, selection tools under them), with a `baseline` prop that hides the Site field or the Analysis field and toggle when the list fixes them.

## Checks

| Check | Result |
|---|---|
| Backend tests | Pass: `favorite=true` reaches the query and other values are refused before the session; the catalog lists only the account's own favorites, combined with other filters, and drops an unstarred game. |
| Tests | Pass: dashboard cards and status lines (connected, disconnected, failed), sub-menu order and current section, list baselines and their hidden fields, empty lists linking to Admin, getting games on Admin, and the restored filter tests. |
| Browser | Checked at 480, 1024, 1440, and 1920px: dashboards centred (Training two by two, Games three by two), cards growing with the window, and the Games sub-menu. |
