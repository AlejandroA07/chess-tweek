# Training and Games dashboards

Owner requests, 2026-12-05: a dashboard for each area with no introduction text, starting with Training and Games; games fetched only on Admin; the earlier Games filter back.

## Shared dashboard cards

`DashboardCards` (with `DashboardCards.module.css`) renders a dashboard: two cards across (one below 560px), each spanning four subgrid rows (title, description, status, action) so a row's cards are the same height and line up. Padding, gaps, and type grow with the window through `clamp()`. The status line is a `CardStatus` (`loading`, `ready` with a sentence, `failed`), or null while disconnected, when the dashboard's `disconnectedText` shows. `App` sets `data-centered` on the page title and the workspace stack for a dashboard (centred title and cards) and gives dashboards the wide workspace.

## Training Dashboard

The Thinking Practice home (`#/training/thinking`) is the Training Dashboard, titled "Training Dashboard". The Training header link opens it, and the sub-menu lists Dashboard, Guided Game, Guided Reasoning, Puzzle Loop, then the Grandmaster Thinking Method course (`#/training`). `useDashboardStatus` (`trainingDashboardStatus.ts`) reads saved games, the Puzzle Loop overview, and course progress only while connected; Guided Reasoning reuses the catalog and progress Thinking Practice already loads.

## Games Dashboard and lists

`gameLists.ts` defines the four lists (key, title, route, card text, baseline filters, count noun). `#/games` is the Games Dashboard (`GamesDashboard`), whose status lines are each list's total from `requestCatalogTotal` (a one-game page). `#/games/{all,lichess,chesscom,analyzed}` render `GamesLibrary` with the list's key; its filters start at the list's baseline, Clear filters returns there, and the baseline is never counted as an active filter. `GamesLibrary` no longer has a heading or the Get Games buttons. A Game Review whose session has ended still shows the library's connection prompt.

## Admin Get games

`AdminGames` is the first Admin section: Get Lichess Games and Get Chess.com Games open the existing `GameRetrievalPanel` drawer, and focus returns to the button that opened it. The panel's "Add your chess.com username on Admin" link closes it.

## Filter

`GameCatalogFilters` and its styles are back to the version before the three-band style (`Filter` disclosure, `Analyzed only`, fields in one panel, selection tools under them), with a `baseline` prop that hides the Site field or the Analysis field and toggle when the list fixes them.

## Checks

| Check | Result |
|---|---|
| Tests | Pass: dashboard cards and status lines (connected, disconnected, failed), sub-menu order and current section, list baselines and their hidden fields, empty lists linking to Admin, getting games on Admin, and the restored filter tests. |
| Browser | Checked at 480, 1024, 1440, and 1920px: dashboards centred two by two, cards growing with the window, and the Games sub-menu. |
