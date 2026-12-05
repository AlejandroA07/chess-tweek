# Header navigation, filter style, and scroll loading

Owner requests, 2026-12-05: a menu in a header instead of the side bar, the Games filter in the style of `docs/app-material/filter-style.png`, and older games loading by scrolling.

## Header navigation

`App.tsx` renders one sticky header (`appHeader`): the wordmark, the compact-menu toggle, and the Primary navigation as a row. Training and Puzzles keep their sections (`TRAINING_SECTIONS`, `PUZZLE_SECTIONS`) and show a chevron. Their sub-menu list is rendered only while it is open (`openMenu`): on `mouseenter` of the item, or while focus is inside it; it closes on `mouseleave`, when focus leaves the item, on Escape (focus returns to the item, which does not reopen until focus leaves), when a section is chosen, on a `pointerdown` outside the navigation, and on every route change. Menus are keyed by the item's address. On touch (`pointerType === 'touch'`), a tap on an item whose sub-menu is closed opens it and cancels the link; a tap with it open follows the link. Rendering the list only while open also keeps Puzzles' "Dashboard" and "Openings" sections from duplicating the header's own link names. The item carries `aria-expanded`; the current destination has `aria-current` with a primary underline, and the current section a primary left rule.

Below 1100px the destinations fold behind the existing "Open navigation" toggle, with every sub-menu listed in place. The account region of the side bar is gone; on Dashboard a connected account shows one "Lichess · Connected as {name}" line, and the connection panel stays on Dashboard (disconnected) and Admin. The page title is a slim heading under the header. The workspace is up to 80rem wide (92rem for wide views). The header height is the `--header-height` token; the Games selection bar sticks below it. On board views (`[data-active-board]`) the header is not sticky, so the board keeps the window's height. The folded menu scrolls inside the header on short screens. The drop-down uses the `--shadow-popover` token, and so does the sticky Games selection bar, which referred to an undefined `--shadow-panel` and so had no shadow.

## Filter style

`GameCatalogFilters` is one panel in three bands, following the reference: a canvas-toned row of bordered choices with their labels inside (Site, Result, Color, Speed, Analyzed only, More filters, Sort games); under More filters, a warm-toned grid of labelled fields (Analysis, Opponent type, Opening with a search icon, Games from, Games to); and a white footer with the filter status ("No active filters — showing all games" or "{n} filters on", with Clear filters) and the selection tools on the right. Select chevrons and icons are CSS and inline SVG with project tokens; no dependency was added.

## Scroll loading

`GamesLibrary` watches a sentinel at the end of the list with an `IntersectionObserver` (600px ahead of the view) and loads the next page with the existing request. Loading by scroll never moves focus, so the page does not jump; the "Load older games" button still loads and moves focus to the count, as before. After a failure, including an empty page before the end, the observer stops until the button is used. The observer reads the latest load function from a ref updated in a layout effect, not during render. Without `IntersectionObserver`, only the button loads.

## Checks

| Check | Result |
|---|---|
| Tests | Pass: hover, keyboard, and touch sub-menus (Escape, focus leaving, tap outside, second tap), the current section, the compact menu listing sections, the Dashboard status, the filter bands and status, scroll loading without focus movement, and no repeat after an empty page. |
| Browser | Checked with sample data at 1440px and 390px: the header and drop-down, the filter bands, and 120 games loading by scrolling. |
