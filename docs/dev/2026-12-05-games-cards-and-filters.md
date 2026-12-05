# Games cards and filters

Owner requests, 2026-12-05: cards that show what matters for choosing a game to analyse, and a lighter filter.

## Cards

The card heading is the opening and variation (`{ECO} · {name}`, or "Opening unavailable"). The opponent follows as one small muted line, "vs {title} {name}", above the rating line. The details start with Moves and no longer show the variant. `GET /api/games` adds `moves` to each card: full moves played, `(plies + 1) / 2` over the stored SAN (`GameCatalogController.moveCount`), so a last move without a reply counts as one. The client accepts 0 to 10,000.

## Filters

`GameCatalogFilters` shows a Filter disclosure button (`aria-expanded`, with "{n} on" while filters narrow the games), an "Analyzed only" toggle (`aria-pressed`, a decorative check mark when on), and a text "Clear filters" while anything narrows the games or the order is not newest first. The fields (Site, Result, Color, Speed, Analysis, Opponent type, Opening, Games from, Games to, Sort games) appear only when Filter is open; `GamesLibrary` keeps the open state so a reload does not close them. There is no Variant field.

The Analysis field offers All games, Analyzed, and Not analyzed yet; Analyzed only is its shortcut. `analysis=analyzed` and `analysis=not_analyzed` are new allow-listed values: both require analysis eligibility, and add `EXISTS` or `NOT EXISTS` over `game_review_analysis_version` for the same account, source, and game, so an analysis of either side's moves, with any engine profile, counts, as on the card's own status. `eligible` stays a request-only value for Select All Filtered, which keeps the chosen analysis state when there is one.

Select All Filtered, Clear Selection, their explanation, and their outcome messages sit under the fields in the same panel, rendered in every library view, and shown while a game is selected, a filter narrows the games, or a selection request runs or reports its outcome.

The API still accepts `variant` and `analysis=catalog_only` from earlier clients; the interface no longer sends them.

## Checks

| Check | Result |
|---|---|
| Boundary | Pass: the analysis filter accepts only documented values; the subquery is a constant, correlated by account. |
| Tests | Pass: controller mapping and move count, persistence of analyzed and not analyzed per account, the Filter disclosure, Analyzed only, selection tools visibility, and the card layout. |
