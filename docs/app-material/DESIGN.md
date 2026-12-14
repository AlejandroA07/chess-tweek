# Chess Tweek design system

- **Status:** Approved canonical direction
- **Approved:** 2026-07-22
- **Primary reference:** [`reference-dashboard-shell.png`](reference-dashboard-shell.png), the Hero / Grandmaster Studio dashboard
- **Initial target:** Desktop web application at 1280–1440 px

This document is the visual source of truth for implementation. The supplied screenshots and exports are reference material; when they conflict with this document or the product specification, this document and the product specification win.

## Design intent

Chess Tweek should feel like a calm chess analysis studio: warm, focused, precise, and crafted without becoming ornate. Its visual language combines the geometry of a chessboard with the restrained character of mahogany and maple wood.

The interface must not look like a generic SaaS dashboard or an arcade chess site. Avoid purple, neon, gradients, glassmorphism, oversized marketing text, excessive shadows, emoji headings, reward effects, and decorative clutter.

## Canonical decisions

- Use the Hero / Grandmaster Studio visual language across every route.
- Apply the low-contrast light chessboard pattern behind every main workspace.
- Keep navigation, cards, forms, tables, dialogs, and chessboards on solid surfaces so the pattern never reduces readability.
- Use the hero's typographic Chess Tweek wordmark with the subtitle “Analysis Studio.” Do not use “Grandmaster Studio” as the product name.
- The browser favicon is a canvas-colored (`--color-canvas`) knight silhouette on a rounded primary (`--color-primary`) square, `frontend/src/favicon.svg` (owner request, 2026-12-11).
- Use the approved application navigation: Dashboard, Training, Games, Reports, Puzzles, Openings, and Admin. Openings was added by owner decision on 2026-11-27 for the Stage 10 opening explorer.
- There is one light theme in v1. Do not add an incomplete dark theme.

## Color tokens

Implementation should expose these as semantic CSS custom properties rather than scattering raw values through CSS Modules.

| Token | Value | Role |
|---|---:|---|
| `--color-canvas` | `#FFF8F5` | Main application canvas and pattern base. |
| `--color-pattern-square` | `#F5D3BD` | Checkerboard square before the global 10% opacity treatment. |
| `--color-surface` | `#FFFFFF` | Primary cards, dialogs, tables, and forms. |
| `--color-surface-subtle` | `#FFF1E9` | Inputs, selected rows, quiet grouped areas. |
| `--color-surface-warm` | `#FFEADD` | App header and stronger grouped regions. |
| `--color-text` | `#29180A` | Primary text and high-contrast icons. |
| `--color-text-muted` | `#54433A` | Secondary copy and metadata. |
| `--color-primary` | `#6C2F00` | Primary actions, active navigation, and focus emphasis. |
| `--color-primary-hover` | `#8B4513` | Primary hover/pressed treatment. |
| `--color-border` | `#DAC2B6` | Default borders and dividers. |
| `--color-border-strong` | `#877369` | Strong input or structural border. |
| `--color-success` | `#3E4C31` | Verified success only. |
| `--color-warning` | `#765B18` | Warnings and inaccuracies. |
| `--color-error` | `#BA1A1A` | Errors, blunders, and destructive actions. |

Measured WCAG contrast ratios for core pairings:

- Primary text on canvas: `16.27:1`.
- Muted text on canvas: `8.92:1`.
- White on primary: `10.27:1`.
- White on primary-hover: `7.10:1`.
- White on error: `6.46:1`.
- White on success: `9.20:1`.
- Warning on canvas: `6.10:1`.

Do not use the pale pattern, border, or container colors as text colors.

Chessboard and evaluation tokens (added 2026-11-14 for game review):

| Token | Value | Role |
|---|---:|---|
| `--color-board-light` | `#F3DCC6` | Light board squares (maple). |
| `--color-board-dark` | `#B98563` | Dark board squares (mahogany). |
| `--color-board-last-move-from` | `rgb(108 47 0 / 18%)` | Quiet overlay for the square a shown move left. |
| `--color-board-last-move-to` | `rgb(108 47 0 / 32%)` | Stronger overlay for the destination of the shown move. |
| `--color-board-arrow` | `rgb(62 76 49 / 85%)` | Engine best-move and user-annotation arrows, plus the engine-line banner rule. |
| `--color-eval-white` | `#F3DCC6` | White's share of the evaluation bar. |
| `--color-eval-black` | `#54433A` | Black's share of the evaluation bar. |

Pieces use filled chess glyphs from the system symbol font: white pieces are surface-white with a primary-text outline, black pieces are primary text. Square coordinates use the technical typeface on every board edge square.

## Shared chessboard background

The checkerboard background is mandatory on every page workspace, including first run, Dashboard, Training, Games, Reports, Puzzles, Openings, and Admin. It is decorative and must be hidden from assistive technology.

Canonical construction:

```css
background-color: #fff8f5;
background-image:
  linear-gradient(45deg, #f5d3bd 25%, transparent 25%),
  linear-gradient(-45deg, #f5d3bd 25%, transparent 25%),
  linear-gradient(45deg, transparent 75%, #f5d3bd 75%),
  linear-gradient(-45deg, transparent 75%, #f5d3bd 75%);
background-position: 0 0, 0 32px, 32px -32px, -32px 0;
background-size: 64px 64px;
opacity: 0.1;
```

Implement the pattern on a dedicated pseudo-element below page content. Never apply `opacity` to a container that owns readable content. Do not combine it with photographs, animated patterns, or heavy wood grain. Solid content regions must cover the pattern completely.

## Typography

| Role | Family | Size / line height | Weight | Usage |
|---|---|---:|---:|---|
| Display | Playfair Display | `48 / 56px` | 700 | Rare Dashboard or first-run hero only. |
| Page title | Playfair Display | `32 / 40px` | 600 | One page title per view. |
| Section title | Playfair Display | `24 / 32px` | 600 | Major content sections and panel titles. |
| Body large | Manrope | `18 / 28px` | 400 | Introductory copy. |
| Body | Manrope | `16 / 24px` | 400 | Default readable content. |
| UI small | Manrope | `14 / 20px` | 400–600 | Controls, metadata, and compact tables. |
| Technical | JetBrains Mono | `13 / 20px` | 500 | Moves, evaluations, FEN fragments, clocks, and numeric engine data. |
| Label | JetBrains Mono | `12 / 16px` | 500 | Short labels with `0.05em` letter spacing. |

Rules:

- Use Playfair Display sparingly; never use it for form labels, buttons, tables, or move notation.
- Avoid all caps except very short technical labels.
- Use tabular numbers for clocks, ratings, counts, and aligned evaluations.
- Design for realistic long opponent names, opening names, error explanations, and translated text.
- Font delivery must work without runtime CDN requests. Stage 1 must choose and verify a licensed build-time or self-hosted mechanism before implementation.

## Spacing and layout

- Base unit: `8px`; `4px` is allowed only for fine internal alignment.
- Standard scale: `4, 8, 16, 24, 32, 48, 64px`.
- App header: approximately `72px` high, across the full width (owner request, 2026-12-05: the side bar became a header).
- A slim page title follows the header; the main workspace starts close to it, up to `80rem` wide (`92rem` for wide views); horizontal padding stays fluid and reduces before content becomes cramped.
- Standard grid gutter: `24px`.
- Main content uses a fluid grid and should not exceed the readable width of its task.
- When a board is displayed in a lesson, puzzle, or game review, use the full width under the header for a square board with adjacent content; retain a clear return link. On those views the header scrolls away with the page instead of staying pinned, so the board keeps the window's height.
- Dense tables use alignment and whitespace before adding more borders.

Responsive behavior:

- At `1100px` and wider, the header shows every destination in one row; use the multi-column workspace, except when a board is displayed.
- Between `768px` and `1279px`, reduce outer padding and collapse secondary panels before shrinking primary content excessively.
- Below `1100px`, the header folds its destinations behind a labelled menu toggle, listing each sub-menu in place under its item; on a short screen the open menu scrolls inside the header. Below `768px`, stack content in task order.
- At `320px`, controls remain usable without page-level horizontal scrolling; chessboards scale to the viewport.

The supplied design review is desktop-first. Responsive layouts must preserve hierarchy rather than invent a separate mobile design language.

## Shape and elevation

- Controls and small containers: `4px` radius.
- Cards and large panels: `8px` radius.
- Chessboards: square, with no decorative rounding that changes board geometry.
- Default surfaces use a `1px` warm border and no shadow.
- Dialogs and popovers may use `0 8px 32px rgb(44 30 26 / 8%)`.
- Primary buttons may use one restrained bevel; do not repeat bevels on ordinary cards.
- Inputs can use a subtle inset treatment, but their boundary and focus state must remain obvious.

## Application shell

The persistent desktop shell contains:

1. A header across the top with the Chess Tweek wordmark and “Analysis Studio” subtitle on the left.
2. Navigation in the header, in this order: Dashboard, Training, Games, Reports, Puzzles, Openings, Admin.
3. A slim page title under the header.

The Lichess connection is shown only on Dashboard (a one-line "Lichess · Connected as {name}" status, or the connection panel) and Admin, not in the shell (owner decision, 2026-12-05).

Do not add global search, Go Pro, notifications without a real feature, chat bubbles, Play Bot, Coach, Opening Lab (the real Openings destination is not a lab), Endgames, Settings, or Help merely because they appear in generated references.

The selected navigation item uses a primary-brown underline (a left rule in the folded menu), icon, and bold text. Selection must not rely on color alone. Hovering an item warms its background a little.

Items with sections (Training, Puzzles) show a chevron. Their sub-menu drops down directly under the item as a solid popover while the pointer is over the item or the keyboard focus is inside it; the item carries `aria-expanded`. Escape closes it and returns focus to the item, and choosing a section, moving to another page, or a click or tap outside closes it. On a touch screen, where there is no hover, the first tap on the item opens its sub-menu and a second tap follows the item's own link. The current section is marked with a primary left rule and bold text (owner request, 2026-12-05).

## Dashboard view (owner request, 2026-12-05)

- Dashboard is titled "Dashboard", centred. While connected, the one-line "Lichess · Connected as {name}" status comes first; while disconnected, the connection panel. Then a tall summary card on the left and the destination cards on the right (stacked, summary first, below 1100px), so the whole Dashboard fits in the window at 1280×800 and larger.
- The summary card (owner request, 2026-12-05, replacing separate rating boxes) is a solid card with a thin top rule, almost as tall as the window. It leads with one small, centred "Ratings" box holding both Rapid ratings side by side: "Lichess" with its Rapid rating and "Chess.com" with the latest Rapid rating from the stored Chess.com games, each with "RAPID" in the technical typeface and the rating in the display face with tabular numbers ("Not rated" without one). No other speed, history, or link. While disconnected the box says "Connect Lichess to see your ratings".
- Under the ratings, the summary lists stored numbers as rows, label on the left and value on the right under thin rules: Lichess puzzles imported (the latest verified snapshot's records, "6,193,530", or "None yet"), Games stored ("120 (80 Lichess, 40 Chess.com)"), Games analyzed, and Own Puzzles. A value shows "Loading…" or "Could not be loaded" on its own row. More numbers may be added here later.
- The destination cards are the Training Dashboard's cards, one per navigation destination except Dashboard and Admin, in navigation order: Training (opens the Training Dashboard), Games, Reports, Puzzles, Openings, beside the summary in a row of three and a centred row of two (owner request, 2026-12-05). They are compact (smaller padding, type, and action) and together take exactly the summary card's height, so all five fit in the window beside it (owner request, 2026-12-05); each keeps its status line and action at the bottom. Status lines: Training "London System 12% · Caro-Kann Defense 3% done" (the Openings Puzzles progress), Games "120 stored games", Reports "No reports yet", Puzzles "1,213 puzzles completed", Openings "12 positions with notes in 2 openings"; "Connect Lichess to see your progress" while disconnected.
- On any dashboard, a short last row sits centred: two cards of three, or a lone card of two.

## Thinking Guide view

The Thinking Guide replaced the Grandmaster Thinking Method (owner request, 2026-12-10; `docs/planning/15-thinking-guide.md`). There is no written move routine, no "Continue lesson" shortcut, no lesson roadmap, and no lessons.

- **Training → Thinking Guide** opens the Thinking Guide page, titled "Thinking Guide" and centred like a dashboard: the shared `DashboardCards`, one per card in order (Opening Readiness, Active Middlegame Play, Calculation, Attack and Defense, and Plans, Conversion and Endgame), two across, with no introduction text. Each card's status line counts the kept lines: Opening Readiness "2 lines kept" (or "Play until you castle, within 10 moves" with none), a later card "2 lines to continue · 1 kept" (or "Keep a line from Opening Readiness to start" with none to continue), and for Conversion and Endgame, which keeps nothing, only "2 lines to continue". While disconnected it says "Connect Lichess to play".
- A card's screen uses the Guided Game play area: "Back to Thinking Guide", then three columns on a wide window, the side boxes exactly as tall as the board and scrolling inside:
  - **Left:** the card's title in the display face, its guiding points as a short list (in parts with small technical-face headings where a card combines old course modules: Calculation Discipline, Attack and Defense, and Plans and Pawn Structures; Conversion and Endgame), then under a thin rule "This move": the verdict of the owner's last move (the playthrough's wording: Stockfish's choice, "… is fine", or the label with "Stockfish preferred …, shown with an arrow"), Stockfish's answer, the line's end, the coach card for a labelled move, and "Take back and play it" with "Keep my move".
  - **Middle:** the evaluation bar and the board, with the step buttons, Flip board, and New game; under the board one sentence naming the side and opening, and under that the move record with labels and "Other moves tried from here".
  - **Right:** the Guided Reasoning questions, the same shared component, always shown.
  - Below 1100px the columns stack in reading order: the guidance, the board, the questions, then the move record.
- Before a game, the board's place holds the choice of where to start. Opening Readiness: "Choose your opening" with two primary buttons, "White: London System" and "Black: Caro-Kann Defense". A later card: "Choose a line to continue", the lines kept from the card before, newest first, each a subtle bordered row with its numbered moves in the technical face, the side and opening, a primary "Continue this line", and "Remove…" that asks "Remove this line?" with "Remove" and "Keep it" in place; with none, "No lines to continue yet" and a link to the card before. While disconnected it says that Stockfish judges through the connected account. The guidance and the questions are shown in every case.
- A later card starts at the end of the chosen line, Stockfish moving first when it is its turn. Under the board, "The line you continue" shows the kept moves, then "Moves in this card (5 of yours)".
- Opening Readiness ends a line on the owner's castling move ("You castled on move n: the opening's job is done…", in the feedback style) or on the owner's 10th move without castling ("10 moves without castling: your king is still in the centre…", in the warning style). Active Middlegame Play ends after 5 owner moves and Calculation, Attack and Defense, and Plans after 10 ("5 moves played: this card's part of the game is done…", in the feedback style). Stockfish's reply to that move is not shown, and the board takes no move there, but every earlier position can be stepped back to and played from. Conversion and Endgame is played out: it ends on checkmate ("Checkmate. You won the game." or "Checkmate. Stockfish won the game."), stalemate, or a draw by the rules, each said in the feedback style ("Draw by repetition: the same position came up a third time…", "Draw by the 50-move rule…", "Draw: neither side has enough pieces left to checkmate…"), and offers nothing to keep. A line that ended by its card's rule (not the 10-move cap, not checkmate or stalemate) shows a primary "Keep for {next card}" under the verdict; once kept it reads "Kept. Continue it in {next card}", with a link, and a refusal is said in words in the error style.

## Puzzle training view

- The Puzzles destination opens a calm training dashboard. It is not a competitive lobby: no invented ratings, scores, streaks, leaderboards, or daily-challenge styling.
- When any Puzzles screen is open, the Puzzles navigation item expands into a sub-menu: **Puzzles Dashboard** (named in full so it is not confused with the app's Dashboard), Themes, Openings, Pattern ladders, Own Puzzles, then "Repetition: normal puzzles" and "Repetition: own puzzles". An entry that is not built yet is plain text with the label **Planned**, not a link. The parent item stays marked as the current section, and the open screen is marked as the current page.
- The Puzzles destination opens the **Puzzles Dashboard** (owner request, 2026-12-05), titled "Puzzles Dashboard", with the Training Dashboard's cards (same layout, sizing, centring, and status line, and no eyebrow, second heading, or introduction) in two rows of three (two across below 1100px): Random, Themes, Openings, Pattern ladders, Repetition, and Own Puzzles. Each card's status line is in words, never a score: Random "1,213 puzzles completed" (every completed puzzle sits in one Training List, Mastered included), Themes "65 themes" (without "Healthy mix"), Openings "120 opening families", Pattern ladders "48 patterns", Repetition "1,210 puzzles to repeat; 3 Mastered", Own Puzzles "4 new Own Puzzles"; or "Connect Lichess to train puzzles" while disconnected.
- The Themes page mirrors the Lichess Puzzle Themes page: the same sections in the same order (Phases, By openings, Motifs, Advanced, Mates, Mate themes, Special moves, Goals, Lengths, Origin), without "Healthy mix". Every theme is listed, not collapsed, in a two-column grid. Each theme shows a muted line icon (or chess glyph), its name, its puzzle count in the technical typeface, and a one-line description in Chess Tweek's own words. The whole entry is one link that opens a puzzle. "By openings" lists the most popular opening families and a "More »" link to the Openings page.
- The Openings page lists opening families with counts. Selecting a family reveals its variations and a family practice link. A labeled Order control offers Most popular (the default) and Alphabetical, and a labeled filter narrows families and variations. My Openings opens a personal list with add, remove, favorite, and ordering controls for families and variations; favorites appear first.
- The player puts the project chessboard first, with the facts beside or below it: side to move, Lichess rating, owner moves to find, current Training List, fast-solve limit, and Wrong Moves. The setup move is highlighted as the last move.
- Opening a theme, an opening, or Random goes straight to a puzzle; there is no intermediate start screen. After a puzzle is complete, the board stays open for local exploration and says that those moves are not saved.
- A Wrong Move leaves the position unchanged and is reported in text with a warning rule. A correct move shows the opponent's reply on the board. A hint marks one square with a green inset ring and says so in that square's accessible name.
- The normal-Puzzle Repetition dashboard uses the same module cards: one per active Training List (Hard to Solve, Wrong Moves, Worth Repeating, Retiring) in progression order, then Mastered. Each card shows the list's puzzle count in the technical typeface and, in words, what it takes to leave the list. Its action starts a Practice Session; an empty list states that it has no puzzles instead of offering the action.
- A Practice Session opens straight to its first puzzle in the same player, with a "Session" fact such as "3 of 12" and a back link to Repetition. When every puzzle has been presented, the next round starts at once in a new order, without leaving the board: the fact reads "Round 2 · 1 of 12" and one muted line says that a new round has started (owner request, 2026-11-21). Only an empty list, or a session replaced by another one, stops the player, with one action to start again.
- The Mastered view groups Mastered puzzles under "By theme" (most puzzles first, without "Healthy mix") and "By opening" (families with their variations, laid out like the Openings page), each with its Mastered count. Each entry opens practice for that category. The view and the practice player both state that practice never changes Mastered status, and Hint and Show solution say so in place of the Hard to Solve warning.
- Hint and Show solution state next to the controls that either one places the puzzle in Hard to Solve and restarts its progress there. A used Hint stays disabled with a label that says it is shown on the board. Completion states the list result in words (for example, "Moved from Retiring to Hard to Solve."), Solve Time against the limit, Wrong Moves, hint use, the source game link, and one next action.

### Pattern ladders view

- The Pattern ladders page lists the ladder patterns in the Themes page layout and wording: only the Motifs, Advanced, and Mate themes sections, in that order, each pattern with its icon, name, ladder puzzle count in the technical typeface, and description. A ladder count includes only quality-gated puzzles, so it is smaller than the theme's count on the Themes page; the page says so. Each entry links to its ladder.
- A ladder page names the pattern and uses the module cards: one per rating package in rating order (Below 1000, 1000–1399, 1400–1799, 1800–2199, 2200–2599, 2600 and above), each with its puzzle count in the technical typeface and, in words, the owner's place ("At puzzle 34 of 6,140. Last rating 1187." or "Not started."). Its action is Start or Continue. A package with no puzzles says so instead of offering the action. A started package also offers a text-style Restart, which confirms inline with "Keep my place" (initial focus) and "Restart package", and states that only the place is forgotten and Training Lists are unchanged.
- A ladder page leads with a full-width Fast ladder card above the package cards. It explains the run in words (one random puzzle from each 200-point step up to 2000–2199, then one combined with each other pattern, rated 2000–2199 or as near as possible, a new random set every time) and offers "Start fast ladder".
- A package card with more than one puzzle also offers a labeled "Go to puzzle (1–N)" number field with Go (disabled until the number is in range), and "Last 20" and "Last 10" buttons, each shown only when the package has at least that many puzzles. Each moves the place and opens the package there.
- The fast ladder player is the normal player with a "Step" fact ("Rated 1400–1599", "Rated below 800", or "With Pin"), a "Fast ladder" fact such as "3 of 27", and "Next in fast ladder". When the run ends it says so and offers "Back to" the pattern (with focus); it never draws a new set by itself.
- The ladder player is the normal player with a "Ladder" fact such as "Puzzle 35 in 1000–1399", the package in the eyebrow, a back link to the ladder, and "Next in ladder" as the next action. At the end of a package it explains that no puzzle is left above the owner's place and offers "Choose a package" (with focus) instead of trying again.

### Own Puzzles view

- Own Puzzles use the same cards, player, list modules, and wording rules as normal Puzzles, and never mix with them. Each screen names its kind in the eyebrow ("Own Puzzles", "Repetition · Own puzzles").
- The Puzzles Dashboard's Own Puzzles card has the single Open action of every dashboard card; New Own Puzzles is reached from the Own Puzzles dashboard.
- The Own Puzzles dashboard leads with three module cards: New Own Puzzles (its count, split into Lichess and chess.com in words), Own Repetition, and Discarded (its count). A card with nothing to open says so instead of offering the action. Below them, the Training List counts in progression order, each non-empty list with a View link to its puzzles. Then one summary panel of every kept Own Puzzle by opening family, game phase (in game order), and tactic, with counts in the technical typeface. These summaries are counts only; practice by group exists only for Mastered. With no Own Puzzles at all, one empty state explains that My Moves analysis creates them and links to Games.
- New Own Puzzles mixes both sites by default (owner decision, 2026-11-23). A labeled "Games from" control (All sites, Lichess, chess.com, each with its count) filters the list, and a labeled "Solve in" control (Newest first, Random order) sets the order for solving. Both are kept in the route. The primary action "Solve New puzzles" opens the player with those choices. The list itself is always newest game first, paged 20 at a time with Previous and Next and a "21–25 of 25" range.
- Each Own Puzzle row shows the severity (Inaccuracy, Mistake, or Blunder) as text with its semantic color, and the game phase, the full opening name (wrapping, never truncated), the proven tactic labels in Game Review wording, and the site, date, and move ("Move 12 (Black)"). It also offers an "Open source game" link. A New row also offers Solve and Discard.
- Discard always confirms inline in the same row or player panel. The confirmation names the puzzle, says that it leaves New and never enters a Training List and can be restored, and offers "Keep it" (or "Keep solving") with initial focus and "Discard puzzle" as the destructive action. After a discard from a list, a status line names the puzzle and focus moves to the page heading. After a discard in the player, the next New puzzle opens with the same status line and focus on its heading. A refused discard says that nothing has changed.
- Discarded lists discarded puzzles with Restore, and states that Restore returns a puzzle to New with no progress. Restore needs no confirmation.
- The Own Puzzle player is the normal player with these differences. The eyebrow above the board shows severity, phase, and opening family instead of a rating. While a New puzzle is open, a text-style Discard action follows Hint and Show solution. After completion, the source link opens the Game Review at the puzzle's move. No source link appears before completion, because the review shows the best move.
- "Open source game" opens the Game Review with My Moves selected and the finding at that move in view, exactly as if it had been chosen from the findings list.
- Own Repetition and Mastered Own Puzzles mirror the normal-Puzzle Repetition dashboard and Mastered view. Mastered Own Puzzles are grouped by opening, game phase, and tactic instead of by theme and Lichess opening.

## Openings view

- The Openings destination opens the **Openings Dashboard** (owner request, 2026-12-05), titled "Openings Dashboard", with the Training Dashboard's cards (same layout, sizing, centring, and status line) in two rows of two: Explorer, My Openings, Studies, and Repertoires (Stage 11, 2026-12-05). Their status lines: Explorer "Masters, Lichess, and your own games"; My Openings "12 positions with notes in 2 openings" or "No notes yet"; Studies "3 of 20 studies saved" or "No studies saved yet"; Repertoires "2 repertoires with 9 prepared moves" or "No repertoires yet"; "Connect Lichess to explore openings" while disconnected. The card descriptions carry what the old home page's introductions said: the starter notes for the London System and the Caro-Kann Defense, and that studies are downloaded only when added or refreshed, kept on this computer, and belong to their authors.
- The Openings navigation item has a sub-menu like Training: Openings Dashboard, Explorer (`#/openings/explore`, marked for every explorer position), My Openings (`#/openings/mine`), Studies (`#/openings/studies`), Repertoires (`#/openings/repertoires`, marked for every repertoire page). Each page is titled with its name and has no eyebrow, second heading, or introduction.
- My Openings lists the positions with notes: starter notes grouped by opening in authored order, then "Your other notes". With no notes it says so and links to the Explorer. Each entry is a link with its title (or "Your note"), its moves in the technical typeface, its source ("Starter note" or "Your note") as a short label, and a one-line excerpt.
- The explorer is a board view titled "Explorer": the board uses the full width and "Back to Openings" (the dashboard) leads. The board is on the left and the panels on the right on wide screens; they stack in task order on narrow screens. Under the board are Start, Back, Forward, End, and Flip Board, plus one muted line naming the side at the bottom and the side to move.
- The Line panel lists the moves as buttons in the technical typeface, with move numbers. The current move is marked with a primary underline and `aria-current`, not by color alone. Choosing a move shows that position; playing a new move from an earlier position replaces the rest of the line.
- The Note panel shows the note at the position: its source label, its title when it has one, and its text with line breaks kept. Actions: Add note or Edit note (Add note also when a starter note is hidden), Restore starter note when the owner's text replaces or hides a starter note, and a text-style Delete note for the owner's own note elsewhere. Delete confirms inline ("Keep note" has initial focus). Restore starter note over the owner's own text also confirms inline, names the starter note, and says that the owner's text will be deleted ("Keep my note" has initial focus); restoring a hidden starter note needs no confirmation. While the editor is open, the board, the line, and the move buttons are disabled and one muted line says to save or cancel the note first, so a draft is never lost. After a save, restore, or delete, focus moves to the panel heading. The editor has a visible label, the 4,000-character limit and count, and says when empty text hides the starter note. A failed save, restore, or delete says that nothing has changed; a failed save keeps the text. A status line clears when the position changes.
- The "Games from this position" panel has a labeled radio group: Masters, Lichess, and My games. Lichess shows Speeds and Rating groups as labeled checkboxes; the default is Rapid with the strongest group, 2500 and above (owner decision, 2026-11-27: strong players only). My games shows labeled selects for Played as, Speed, and Site.
- Statistics lead with the ECO code and opening name (Masters and Lichess), then the game count and the White, draw, and Black shares as text. The moves table has a Move column whose cells are buttons showing the move and named "Play {move}", then Games, "White / Draws / Black" as percentages in text above a thin decorative bar (maple, border, and dark wood colors; hidden from assistive technology), and Average rating for Masters and Lichess. Then the top games (Masters and Lichess) or "Your recent games here" with links to their Game Reviews (My games).
- Every Lichess answer says when it was saved. A stale answer says in a warning-rule notice that Lichess could not be reached and gives the saved date. A rate limit names the wait in seconds and says that My games still works; both failures offer "Try again".

### Repertoires view

- The Repertoires page (`#/openings/repertoires`) has two panels. "Your repertoires" lists each repertoire as a display-type link with its colour as a short label, its start in the technical typeface ("From the first move" or "After 1. e4"), and a muted line with its prepared-move count and coverage target. "New repertoire" has a labeled Name field, a "You play" radio group (White or Black), the start in the technical typeface, a muted line saying that a later start comes from the Explorer's "New repertoire from here", and "Create repertoire" as the primary button. Opened from the Explorer (`#/openings/repertoires/new/line/…`), it starts after the Explorer's moves and preselects the side not to move. Failures (name taken, too many) are alerts that keep the form.
- The explorer's Line panel offers "New repertoire from here" beside "Study this variation" for lines from the standard start.
- A repertoire (`#/openings/repertoires/{id}[/line/…]`) is a board view titled "Repertoire", laid out like the explorer, with "Back to Repertoires" leading. The board opens from the repertoire's colour. Under it are the explorer's step and Flip Board controls and the muted side line. It is a viewer: a move played on the board only explores, and the repertoire's moves are never edited here (they come from the repertoire trainer).
- The first panel has the repertoire's name, a muted line with its colour, start, and prepared-move count, and the position's state in a rule-marked line, in words: not in the repertoire; your move with nothing prepared yet (warning rule) or "you play {move}" (success rule); or the opponent's prepared replies. Then the line's moves as the explorer's move buttons, and "Prepared here": each prepared move as a button that opens it.
- Coverage says what is counted ("Lichess Rapid games rated 1600–1999") and the target. "Check coverage" (primary) shows the covered percentage large in the technical typeface, the gap count, and the positions checked, in a status region; a stop for a rate limit, an unreachable Lichess, or an unfinished check is a notice that says checking again continues, the percentage reads "At most n% covered so far", and a muted line says the real share may be lower. "Go to next gap" and "Go to biggest gap" open a gap's position (after the unanswered reply, for a reply gap). The gap list (first 30) has one button per gap ("No answer to 2… c5", "No move prepared after n moves", or "Rarer replies Lichess does not list, after n moves") with its game count; the gap last opened is marked with a primary underline and `aria-current`. After a change, a muted line says the repertoire changed since the check.
- The Note panel is the explorer's, with the same editing lock: notes are shared with the explorer.
- "Moves played here" lists the Lichess Rapid 1600–1999 moves like the explorer's table, with a Repertoire column in words: "Your move" or "Prepared" (success chip), "Gap" (warning chip), "Below target", or a dash. A covered position says so in a success-rule line.
- "All lines" shows the repertoire as nested move links on request (first 400 moves), marking "(transposes)" instead of repeating a position. "Settings" has labeled Name and "Coverage target (games)" fields with help text, "Save settings", and a text-style "Delete repertoire" that confirms inline ("Keep repertoire" has focus) and says notes stay. "PGN" has "Export as PGN" (a download) and a muted line saying the export holds every line with the notes as comments.

### Repertoire trainer view

- A repertoire's view has "Train this repertoire" (primary) in its first panel; the session summary offers it again. While a session starts, a muted status line says Stockfish may take a few seconds for a new position. The trainer (`#/openings/repertoires/training/{session}`) is a board view titled "Repertoire Trainer", laid out like the explorer, with "Back to {repertoire}" leading.
- The board opens from the repertoire's colour and takes a move only when the session asks for one. Under it, one rule-marked status line says what to do in words: "Your move: play the move your repertoire plays here.", "Play {move} to go on." (warning rule) after a mistake, "Getting the next position…", or "Checking…" while the server works. A wrong move goes back on the board, and the right move is drawn as the engine arrow until it is played.
- The side panel is titled "Training {repertoire}" with a muted line: the colour played and "n of 20 moves answered". When a line has ended, a muted line says this is a new one. A right answer is a success-rule line: "Right: {move}. Your opponent answered {reply}." A mistake is a warning-rule line naming both moves with their scores in pawns from the owner's side in brackets ("+0.3", "−1.2", "mate in 2"), a muted line on what the scores mean and that the position comes back, and the note under a "Note" heading. When Stockfish prefers another move, a notice says so with its score and that progress there starts again, with one button "Play {move} from now on". A waiting session is an alert notice that names the reason (the Stockfish benchmark, a busy or missing Stockfish, or Lichess slowing down or out of reach) with "Try again". "End the session" is a text-style button.
- When the session ends, "Session summary" shows the share right first time large in the technical typeface with "n of m", a list with the learned positions out of those met and the new positions met, "Weakest positions" as links that open each in the repertoire, a muted line that coverage is checked from the repertoire, "Open the repertoire", and "Train this repertoire".

### Study this variation view

- Opened from "Study this variation" in the explorer's Line panel (at the shown position) and in the Game Review opening answer (at the position before the move that left theory). It is a board view like the explorer: the board uses the full width and "Back to the explorer" leads, returning to the same position.
- An intro card leads with the eyebrow "Study this variation", the opening name as the title ("This variation" when unnamed), the ECO code and the variation's moves in the technical typeface, and how many Masters games reached the position. While it loads, one status line says that the most played Masters moves are being followed.
- The board is read-only and shows the last move's squares. Under it are Start, Back, Forward, End, and Flip Board, and one muted line naming what is shown (the main line or a game), the side at the bottom, and the side to move. The board's accessible name says the same and the move it shows.
- The Main line panel has up to three labeled lists of move buttons in the technical typeface, using the explorer's move-list style: "The variation", "Most played Masters moves" with each move's game count in muted technical text, and "Stockfish continues" with Stockfish's score from White's side. The first move of each list always carries its move number. Where theory ends is stated in a line with a primary left rule, including when the main line repeats a position. A main line cut short by Lichess is an alert with "Try again"; Stockfish problems (benchmark missing or outdated, busy with an analysis, not startable) are named in an alert with "Try again".
- The Masters games panel lists up to 10 games as buttons ("{title} {name} ({rating}) – …") with the result and year. Choosing one replaces the Main line panel with the game's panel (players, event, year, result, its moves, and "Back to the main line") and opens the board at the position the study covers. "Back to the main line" moves focus to the Masters games heading. Only Masters games are shown (strong players only).
- The Note panel is the explorer's, for the shown position, with the same editing lock.
- "Studies at this position" lists the saved study chapters whose main line passes through the shown position: the chapter name as a link to Lichess, "in {study} by {author}" in muted text, the author's comment there with line breaks kept, "The chapter continues {moves}" in the technical typeface, and "Step through this chapter". Stepping replaces the Main line panel with the chapter's panel (its name, the study link, "Back to the main line", its moves, and the comment at the shown move in a polite live region). With no match it says so and links to the Studies page to add studies. It needs no network.
- The Wikibooks panel loads nothing until "Load the Wikibooks page" is pressed. The page shows its title as a link, says when the nearest page covers only part of the line, shows the text in a bounded scrolling box with line breaks kept, and always ends with the credit "From Wikibooks, "Chess Opening Theory", by its contributors, under CC BY-SA 4.0" and "Open on Wikibooks". A saved copy used because Wikibooks could not be reached is stated in a warning-rule notice; failures offer "Try again". A study opened from a saved position says that Wikibooks has no page for it.
- "Puzzles of this variation" names the opening the puzzles come from and says they are Lichess puzzles rated 1800–2199, hardest first, at most the 1,000 hardest per package, that Mastered puzzles are skipped, the place is saved, and attempts count in the Training Lists. A variation never uses its whole family's puzzles: when the library has none tagged with the variation, the panel says so and offers no package. It shows two package cards, Opening and Middlegame, in the pattern-ladder card style: eyebrow "Rated 1800–2199", the name with its count, the place ("At puzzle n of m. Last rating r.") or "Not started.", "Start" or "Continue" as the primary link, and a text-style Restart that confirms inline ("Keep my place" has focus). An empty package says so. A position without a named opening, or a library without its puzzles, says why. Playing a package uses the shared Puzzle player at `#/openings/study/…/puzzles/{opening|middlegame}` with "Study this variation" as its back link, a "Package" fact, and "Back to the variation" when the package is used up.
- Under the study board, "Play from here as {White|Black}" (a filled primary button, the side at the bottom of the board) starts the playthrough at the shown position, from the main line, a Masters game, or a study chapter.
- The Studies page holds the studies panel, without a heading or introduction (the dashboard card says that studies are downloaded only when added or refreshed, are kept on this computer, and belong to their authors); after a batch or a removal, focus moves to the panel. "Starter studies" groups the approved list by opening, each a link to Lichess with its author and either "Saved" or "Add"; "Add all {n} starter studies" adds the missing ones one at a time, a moment apart. Whenever a study is added or refreshed and Lichess asks for a pause, a status line says so once ("Lichess asked for a pause. Continuing with {study} in about {n} seconds."), a muted countdown hidden from assistive technology shows the seconds left, and the same study is tried again, up to three times; any other failure stops and names the study. "Stop adding" ends a download batch or a wait; the panel then says how many studies were saved. "Add a study by link" has a labeled field and "Add study". "Your studies" lists each saved study as a link with its author, chapter count, and saved date, with Refresh and Remove; Remove confirms inline ("Keep study" has focus). A status line names the study being downloaded, and failures are alerts that name the cause (not shareable, not found, too many, no readable chapter, rate limit with the wait).

### Playthrough view

- The playthrough replaces the study's board and panels until "End playthrough", which returns to the study with focus on "Play from here". Nothing is saved; the panel says so.
- The board accepts moves (click, keyboard, or drag) only for the owner's side and only while no request runs. The evaluation bar of the Game Review stands beside it once a position has been searched, and follows every move: Stockfish's search of the shown position when the owner moved from it, the other side's move's own evaluation, or the search after the owner's move. Under the board are Start, Back, Forward, End, Flip Board, and one muted line naming the owner's side, the side at the bottom, and the side to move. The board's accessible name says the same and the move it shows.
- The panel leads with the eyebrow "Play it through with Stockfish" and the title "Your playthrough", a short explanation, and a labeled radio group "Stockfish's time": Quick (the default) and Deep. A polite status line says while Stockfish judges a move or the other side is awaited. While a game analysis holds Stockfish, the status line says that it is waiting and the request is asked again every 5 seconds, with "Stop waiting".
- "This move" states the judgement in a left-ruled line: Stockfish's choice, a fine move with its loss, or the severity in its semantic color as text (Inaccuracy, Mistake, Blunder) with the loss in percentage points or the missed or allowed mate, then Stockfish's preferred move in the technical typeface and its score. The other side's move says whether it is the most played Masters move (with its game count) or Stockfish's best move, and where theory ended. A Lichess failure inside theory is a warning-ruled line. Checkmate and stalemate are stated, by either side.
- For an Inaccuracy, Mistake, or Blunder, the Game Review's coach panel follows the judgement, with the same three questions ("Why?", "What was the threat?", "What should I train?") answered from the playthrough's two searches.
- After a move that was not Stockfish's choice, the board stays on it with the better move drawn as the engine arrow, and "Take back and play it" (filled) and "Keep my move" follow the judgement. A move that ended the game offers only "Take back and play it".
- "Moves" lists the shown line as move buttons in the explorer's move-list style, each owner move with its severity as colored technical text. "Other moves from here" lists the branches at the shown position. A muted line says whether the line is still in Masters theory. Engine and Lichess problems are alerts with "Try again", using the study's wording.
- "Save to Games" (filled) saves the line on the board, from the start through the end of the shown branch. Once saved, a muted line says "This line is saved in Saved Playthroughs" with a link; when the shown line differs, it says so and the button reads "Save changes". Failures are alerts with "Try again", naming a full list (500 playthroughs) or a playthrough that was deleted. The explanation says that an unsaved playthrough is discarded when it ends.
- A saved playthrough opens at `#/openings/playthrough/{id}` with "Back to Saved Playthroughs" leading, an intro card (eyebrow "Saved playthrough", the opening name or "Playthrough" as title, and its summary), and the playthrough at its last move with every verdict restored, so it can be continued. "End playthrough" returns to Saved Playthroughs.
- Saved playthroughs have their own Games page, "Saved Playthroughs" (`#/games/playthroughs`), with no heading or introduction of its own (the Games Dashboard card says that they keep Stockfish's verdicts, are not analyzed again, and count in no game statistics): each playthrough as a link with a muted summary (the side played, moves, inaccuracies, mistakes, blunders, saved date); and a text-style Delete that confirms inline ("Keep playthrough" has focus). With none, it says how to save one.


## Game Review opening context

- The Moves panel of a Game Review leads with an "Opening" block above the move list. It shows the ECO code in the technical typeface and the name from the bundled Lichess opening table for the shown position, or for the last named position before it with one muted line "Last named position: after {move}.". The start position reads "Starting position."; a later position before any named one reads "No named opening yet." It needs no network.
- The block offers "Find where theory ended" as a secondary button, with one muted line saying that it asks the Lichess Masters database about the first 15 moves of both sides and that answers are saved. Nothing is asked of Lichess until the owner presses it. While it runs, the button reads "Checking Masters games…" and is disabled.
- The answer is a status region. It leads with who left theory, "You" or "Your opponent", and the move in the technical typeface, and says how many Masters games had it ("Only 1", "No", or not among the 12 most played). The next lines give Stockfish's stored verdict on that move (the analyzed side's label and best move, or the change in the owner's expected score) and, when the opponent left theory, on the owner's reply. Without an analysis that can judge a move, the line says which analysis to run.
- "Main Masters moves instead of {move}" lists up to three moves, each a button "Show {move} on the board" with its game count. The actions are "Show on the board", "Show Stockfish's move" when the analyzed move was not the best, "Show your reply" when the opponent left theory, "Show Stockfish's reply" when the owner's reply was not Stockfish's best move, and "Open in the explorer". Showing a move on the board moves focus to the board, marks the squares of the move played in the game, draws one arrow, and says both in the board's description and position line. For an alternative, the board shows the position before the played move and the arrow is the chosen alternative. "Show your reply" shows the position after the owner's reply, with the piece on its new square and the arrow along the reply itself. Any navigation returns to the normal game view.
- The move that left theory is underlined with a dashed warning-colored rule in the move list, its row starts with a "Left theory" marker, and its accessible name ends with "left Masters theory". A game that stayed in theory says so. A saved answer used because Lichess could not be reached is stated in a warning-rule line.
- A failure is an alert in a warning-rule line with "Try again": a rate limit names the wait in seconds; an unreachable Lichess says so; both say that the opening name does not need Lichess.

## Thinking Practice (owner decision 2026-11-29; Guided Reasoning delivered 2026-12-02 and replaced 2026-12-09; Puzzle Loop and Guided Game delivered 2026-12-03; Guided Game reworked 2026-12-04; Puzzle Loop replaced by Openings Puzzles 2026-12-10)

- Add **Thinking Practice** as a separate view under Training alongside the Thinking Guide. Use the existing shell, tokens, typography, solid panels, and CSS Modules. Do not add another top-level navigation destination.
- When any Training screen is open, the Training navigation item expands into a sub-menu, like Puzzles: **Training Dashboard** (the Thinking Practice home; named in full so it is not confused with the app's Dashboard), **Guided Game**, **Guided Reasoning**, **Openings Puzzles** (which replaced Puzzle Loop, owner decision 2026-12-10), **Fork families** (owner decision 2026-12-14), then **Thinking Guide** (owner decision 2026-12-02, reordered 2026-12-05; renamed from Grandmaster Thinking Method 2026-12-10). The Training item itself opens the Training Dashboard. The parent stays marked as the current section, and the open screen is marked as the current page.
- Guided Game, Guided Reasoning, Openings Puzzles, and Fork families are titled with their own name in the page title and open with "Back to Training dashboard", with no eyebrow, second heading, or introduction (owner request, 2026-12-05: no describing text at the start of a page).
- The Training Dashboard (owner request, 2026-12-05) is titled "Training Dashboard" (the page title replaces "Training") and shows compact module cards, with no eyebrow, second heading, or introduction. The title and the cards are centred in the window. Cards are as tall as their content and never stretch to fill the window; they sit in full rows, two across, or three across when there are three or six cards, and with five cards in a row of three and a centred row of two, as on the main Dashboard (two across below 1100px; one column on narrow windows), and their padding, spacing, type, and action grow with the window so they fill a large display (owner request, 2026-12-05). The cards in a row have the same width and height, and their parts line up: a thin top rule, the title, a muted description, one status line of saved progress in words under a thin rule ("2 saved games", "4 Own Puzzles in Hard to Solve", "London System 12% · Caro-Kann Defense 3% done", "6 families by forking piece" (or "No fork families yet"), "Start with Opening Readiness"; "Loading…" while the connection is checked, "Could not be loaded" when it or the request fails, and "Connect Lichess to see your progress" only while disconnected; never a score), and a full-width "Open" action directly beneath it, in the sub-menu's order: Guided Game, Guided Reasoning, Openings Puzzles, Fork families, Thinking Guide. This compact card is the bar for the other dashboards; the main Dashboard's cards are the one exception, smaller and sharing out the summary card's height (see "Dashboard view").
- Guided Reasoning (replaced 2026-12-09, owner request) opens straight into the shared puzzle player on the Own Puzzles in Hard to Solve, with no player header. The puzzle panel (the puzzle line, the side to move, the facts, Hint and Show solution) sits under the board, and a "Questions before you move" section fills the column to the right, starting level with the top of the board (owner request, 2026-12-09); on narrow windows the board, the panel, and the questions stack in that order. The section shows every question to ask, in groups (What changed?, Safety, Checks, captures, threats, Candidates, Calculate, Before I move). The groups flow into two balanced columns when there is room, in compact type (smaller below 1400px), so the questions stay about as tall as the board (owner request, 2026-12-09). Each group is a solid subtle panel with a primary top rule and its name in the technical typeface, and its questions are a plain bulleted list to read: nothing is ticked, counted, or saved (owner decision, 2026-12-09). A wrong move asks the owner to go back through the questions. After the solution, the feedback says the board stays open and either side can be moved; nothing more is checked or saved.
- Puzzle Loop (delivered 2026-12-03) is replaced by Openings Puzzles (owner decision 2026-12-10): its old address opens the Openings Puzzles page, and its own page is removed.
- **Openings Puzzles** (owner decisions 2026-12-10, `docs/planning/14-openings-puzzles.md`) has three levels, each titled "Openings Puzzles" in the page title, with no eyebrow or introduction at the top:
  - **The Openings Puzzles page** (centred like a dashboard) opens with "Back to Training dashboard", then one section per opening, "London System (White)" and "Caro-Kann Defense (Black)". Each section has a heading row with the opening's name on the left and its percentage done ("10% done", primary, technical typeface) on the right, above a thin rule. Under it, the shared dashboard cards, one per variation: the variation's name, its package sizes as the description ("Opening 75 · Middlegame 445"), the percentage done as the status line ("14% done"), and "Open".
  - **A variation's page** opens with "Back to Openings Puzzles". A solid panel with a primary top rule holds, on the left, an eyebrow ("Caro-Kann Defense · you play black"), the variation's name, its line in the technical typeface ("1. e4 c6 2. d4 d5 3. e5"), and its percentage done; on the right, the starting position on a small read-only board (at most 18rem), from the owner's side, with the line's last move marked. Below it, two package cards side by side (stacked on narrow windows), Opening then Middlegame, in the shared module-card style: an eyebrow with the rating range ("Rated 1600–1999 · easiest first"), the phase with its size, "Done" ("2% (13 of 524)") and "Solved clean" ("0%") as two labelled values in the technical typeface, then Start (nothing done) or Continue as the primary link and Restart as a text button with an inline confirmation ("Keep my progress" / "Restart package"). An empty package says so and offers no Start; a finished one says every puzzle is done and offers only Restart.
  - **A package** is the shared puzzle player with its header (the opening and phase as the eyebrow, the variation's name as the title, and one line on the range and order), "Back to the variation", and the package's place as the fact beside the board ("Puzzle 12 of 125 · 9% done"). The puzzle board is on the left with the puzzle panel under it; a "Variation starting position" panel (a solid subtle panel with a primary top rule) fills the column on the right from the top of the board, with the read-only starting position from the owner's side and the line under it. On narrow windows the board, the panel, and the starting position stack in that order. After a puzzle, the package's percentage read again ("Opening puzzles: 10% done (13 of 125)", primary, technical typeface), "Next puzzle", "Back to the variation", and the source game link. While a variation or package loads, or fails to load (an alert with "Try again"), its back link stays. When every puzzle is done, the player says so and offers "Back to the variation".
- **Fork families** (owner decisions 2026-12-14, `docs/planning/17-pattern-families.md`) has three levels, each titled "Fork families" in the page title, with no eyebrow or introduction at the top. It keeps progress for the connected account, so it asks to connect Lichess like Openings Puzzles. A family is the piece that forks:
  - **The Fork families page** (centred like a dashboard) opens with "Back to Training dashboard", then the shared dashboard cards, one per family, largest first: the family's name ("Knight forks"), its packages as the description ("1500–1699 25,659 · 1700–1899 15,675 · 1900–2099 12,363 · 2100–2299 5,496"), its size as the status line ("59,193 puzzles"), and "Open". With no families it says that they appear after the Lichess Puzzle database is imported from Admin.
  - **A family's page** opens with "Back to Fork families", then the family's name as the heading and one muted line: "Every fork by a knight, whatever it hits and whatever comes before it. Each package starts with the fewest pieces on the board." Below it, one package card per shown band in rating order, side by side (two across, stacked on narrow windows), in the shared module-card style: the eyebrow "Fewest pieces first", the band ("1500–1699") with its size, the place in words ("At puzzle 34 of 25,659. Last rating 1612." or "Not started."), then Start (not started) or Continue as the primary link and, once started, Restart as a text button with an inline confirmation ("Keep my place" with initial focus / "Restart package") that says only the place is forgotten and the Training Lists are unchanged. A band with fewer than 10 puzzles has no card.
  - **A package** is the shared puzzle player with its header (the eyebrow "Fork families · 1500–1699", the family's name as the title, and one line on the order and that every attempt counts in the Training Lists), "Back to Knight forks", the place as the fact beside the board ("Puzzle 35 of 25,659"), and "Next fork" as the next action. After a puzzle, as in Openings Puzzles, one muted line says the board stays open to explore, followed by the way back and "Open the source game on Lichess". When nothing is left after the place it says so and offers "Back to Knight forks" (with focus) instead of trying again.
- Guided Game (delivered 2026-12-03, reworked 2026-12-04 and 2026-12-09) is one screen with no start screen in between (owner requests, 2026-12-09):
  - **The evaluation bar** (owner request, 2026-12-10), the shared one from the playthrough, sits at the board's left edge once the owner has made a move. It reads Stockfish's evaluation after the owner's last move and keeps it through the opponent's reply until the next move, so it never reads the position the owner is about to move in. It is absent before the first move and for moves saved before scores were kept.
  - **The board** opens in the standard starting position, ready to play, with "Starting position" (a new game from the start; an unsaved game is discarded) and "Flip board" (the owner takes the other side, before or during a game) as secondary buttons beside the board's step buttons, in place of Draw arrow (right-drag still draws arrows), and one line saying what to do ("Play your first move on the board to start.", "Your move: play it on the board.", "Choose your opponent's reply from the list, or play it on the board."). The first move made starts the game; when the opponent moves first in Auto, "Let your opponent move" starts it. There is no choice of start, opponent, or side, and no turn panel or checklist.
  - **Around the board** (owner request, 2026-12-10): the board is in the middle, with a box to its left and a box to its right, each exactly as tall as the board and scrolling inside, and the game record under the board. Below 1100px the board keeps its column and the two boxes stack to its right, with the record under the board; on narrow windows everything stacks under the board. Every panel here is compact: smaller padding, spacing, headings (about 17px), and text (13px), denser tables, and buttons that keep the 44px minimum target.
  - **The left box** holds a status panel only when there is something to say (the game over with its result, the owner's game opened on the board with "Back to the starting position", or a move taken back), then the verdict on the last move in the feedback state. Its first row is "Most played and Stockfish's best" as a primary (brown) button (`aria-expanded`), "Take back e4" as a secondary button beside it, and the verdict to their right when it fits, otherwise under them. The verdict names only errors (owner requests, 2026-12-09): an error is the heading ("5. h3 is a mistake") with what it cost, "Better was", its line, and Stockfish's answer; a move with no error that was not Stockfish's first choice reads "5. h3 is OK" with "Better was" only; Stockfish's own choice has no verdict and a visually hidden heading. There is no "Your last move" title, no "no error" sentence, and no coach card. In the document the verdict comes before the buttons, so its heading leads the panel. Unfolded, under that row, the most played moves before the move and Stockfish's two best moves with their lines (unnumbered), side by side when there is room, the move played marked.
  - **The right box** holds "Your opponent's replies" with a "Manual" toggle button at its top right (primary when on, `aria-pressed`).
  - **Under the board,** the game record, with the title field (its label beside it), "Save this game", and "Stop" on one row and the note about discarding under it.
  - **Your opponent's replies:** in Auto, one line says how replies are chosen ("Auto: the most played reply at 1400–1999; Stockfish 1500 where none were played."), and two text buttons (`aria-expanded`) unfold the settings ("Reply settings") and the Lichess list ("Most played moves"); both are folded at first and stay as the owner leaves them, and settings with an error are never folded (owner request, 2026-12-09). In Manual the list is always there on the opponent's turn. Unfolded, a "Which reply" group offers "Always the same rank" with a Rank select or "At random between" with From and To selects (ranks "1st (most played)" to "12th"; a first rank after the last is an alert and the board waits), and "Stockfish rating where no games are left"; changes apply from the next reply. In Manual those settings are hidden and the owner chooses. The list of Lichess moves (Rank, Move, Games, Share in the technical typeface) is the opponent's list only on their turn, with "Play e5" buttons in Manual; on the owner's turn the panel shows the list the last reply came from, with the played move marked, or says the replies show on the opponent's turn. A Lichess pause or failure is an alert with "Ask again".
  - **Under the board,** "Your last 10 analyzed games" and "Favorites" are grids of cards, three to a row (two below 1100px, one on narrow windows): each card has a thin primary top rule, the result and opponent as a button, a muted summary, and the favorite star; the chosen card is subtle and marked pressed. Choosing one opens it on the board just before the owner's first mistake, stepped with the board's buttons and the arrow keys. Saved games are listed below.
  - **The record** lists the numbered moves with each kept move's error label (none for a move with no error) and retries, how each reply was chosen ("2nd most played of 5, 1,200 games", "your choice", "Stockfish: no games at 1400–1999"), "Take back" on every owner move, Save with an optional title, and Stop with an inline confirmation.
- The view offers **Guided Reasoning**, **Openings Puzzles**, and **Guided Game**, in that teaching order. Each has a plain description and an explicit start/continue action. There are no speed badges, countdowns, streaks, or artificial unlocks.
- Use one shared legal board as the primary workspace and an adjacent question panel, stacked below on narrow screens. Show the current Read, Choose, Test, or Verify question, a labelled short explanation field where relevant, the existing accessible annotations, Not sure, and an explicit continue/commit action. Keep a tentative candidate distinct from a committed move.
- Show worked-example/reference explanations in a distinct teaching or review state. Keep engine scores, best-move arrows, theme clues, and reference answers hidden during independent reasoning, until the relevant answer is committed. Announce question and feedback changes accessibly, preserve drafts, and let the owner restore full questions from compact/no-prompt practice.
- The Guided Game is an explicitly approved untimed local Stockfish training experience. It shares the board and engine work with the opening playthrough; it does not adopt the generated bot-selection/match design, external live-game assistance, online play, or a separate visual system. Keep the current board position visible during engine waiting and recoverable failure.
- Detailed behaviour, feedback limits, and acceptance checks live in `docs/planning/12-thinking-practice.md`. These rules apply when the feature is implemented; delivery status remains solely in `docs/planning/03-delivery-plan.md`.

## Games view (owner request, 2026-12-05)

- Games opens the **Games Dashboard**, titled "Games Dashboard", with the Training Dashboard's cards (same layout, sizing, centring, and status line) in two rows of three (two across below 1100px): All Games, Lichess Games, Chess.com Games, Analyzed Games, Favorite Games, and Saved Playthroughs. Each card's status line is its number of games or playthroughs ("120 stored games", "3 favorite games", "No saved playthroughs yet"), or "Connect Lichess to see your games" while disconnected.
- The Games navigation item has a sub-menu like Training: Games Dashboard, All Games, Lichess Games, Chess.com Games, Analyzed Games, Favorite Games, Saved Playthroughs. A Game Review keeps Games as the current section.
- Each list is its own page (`#/games/all`, `#/games/lichess`, `#/games/chesscom`, `#/games/analyzed`, `#/games/favorites`; Favorite Games lists the starred games) titled with its name, with no heading or introduction above the filters: the filters, the count ("80 Lichess games", "50 of 80 Lichess games loaded"), and the game cards, loading older games by scrolling. An empty list says "No {list} yet" and how games get there: stored games, Lichess, and Chess.com lists say that games are fetched on Admin and link "Get games on Admin"; Analyzed Games says to choose Analyze my moves on a card, and Favorite Games to star a game on its card, both linking "Open All Games". Unstarring a game on Favorite Games takes it off the list at once.
- Games are fetched only on Admin, in a "Get games" section (eyebrow "Game sources") with Get Lichess Games and Get Chess.com Games, which open the existing retrieval panel. In it, the link to add a chess.com username closes the panel to show the Chess.com account section.
- Admin has an "Automatic analysis" section (eyebrow "Analysis") after the Chess.com account section: one muted explanation, a status line with its state in bold and the progress ("12 of 340 Chess.com games have your moves analyzed."), and Turn On (primary) or Turn Off (secondary). The status line is a polite live region; a failure to turn it on or off is an alert (owner request, 2026-12-11).

## Components

### Buttons

- Minimum interactive height: `44px`.
- Primary: primary-brown background with white text.
- Secondary: solid surface with primary border and primary text.
- Tertiary: text action with a visible hover/focus surface.
- Destructive: error color, used only after the exact destructive scope is known.
- Disabled controls remain legible and state why the action is unavailable near the control.
- Loading actions retain their width, disable repeat submission, and show text plus progress indication.

### Forms

- Every control has a persistent visible label; placeholders are examples, not labels.
- Helper, validation, and error text appear in a consistent location.
- Focus uses a `2px` primary outline with a `2px` canvas/surface offset.
- Required, optional, and valid ranges are stated in text.
- Side panels are preferred for multi-field task setup; confirmation dialogs are reserved for short decisions.
- The Get Chess.com Games panel opens on a labelled "What to get" choice (owner request, 2026-12-05): "New games since your newest stored game" (the default) or "A number of games", which shows the count and "Games before" fields. New games are stored oldest first, at most 200 at a time; the outcome says how many are new and, when more remain, to choose Get Games again (or, when a run reached its limit without a new standard game, to choose A number of games). With no Chess.com game stored yet, an alert asks for a first download by number.

### Cards and panels

- Use solid surfaces over the patterned canvas.
- Prefer one border and spacing hierarchy over shadow stacks.
- A thin mahogany header rule may identify analysis or operational panels.
- Entire cards are clickable only when there is one obvious action; otherwise use labeled actions.

### Tables and lists

- Keep headers visible for long lists where practical.
- Use subtle alternating warm rows only when it improves scanability.
- Selected, hover, focus, disabled, and error states must be distinct without relying on color alone.
- Long names truncate visually only when the full value is available by focus or an accessible disclosure.

### Status and severity

- Every status uses text and, when helpful, an icon in addition to color.
- Success, warning, and error colors carry semantic meaning only.
- Chess severities use the product terms Inaccuracy, Mistake, and Blunder consistently.
- Avoid gamified rewards, streak celebrations, and competitive leaderboards.

### Chessboards and notation

- The board is the primary visual element in review and puzzle views.
- Board orientation always has a visible indicator and a labeled Flip Board control.
- Highlight both squares of the selected or last move, with the destination stronger than the origin. Show at most one primary engine line by default. User-created annotation arrows may stack until the next normal left interaction or move clears them.
- A favorite game is marked with a star button (filled when pressed, outlined otherwise, in the primary colour), on each Games card beside its date and in Guided Game's game lists; its accessible name says which game it stars (owner request, 2026-12-04).
- A Games card leads with the opening and variation as its heading; the opponent follows as one small muted "vs {name}" line, and the details start with the game's number of moves and do not show the variant (owner request, 2026-12-05).
- The Games filters sit behind a "Filter" disclosure button (`aria-expanded`, with the number of active filters as "{n} on"), with an "Analyzed only" toggle (`aria-pressed`, filled with a check mark when on) and, when anything narrows the games, a text-style "Clear filters" beside it. The fields (Site, Result, Color, Speed, Analysis, Opponent type, Opening, Games from, Games to, Sort games) wrap in one airy solid panel; there is no Variant field, since the owner plays only standard chess. Select All Filtered, Clear Selection, and their explanation sit under the fields in the same panel, shown only while a game is selected or a filter narrows the games (owner request, 2026-12-05; the three-band `filter-style.png` style was tried and reverted the same day at the owner's request). A list's own condition is not a filter: Lichess Games and Chess.com Games have no Site field, Analyzed Games has no Analysis field and no Analyzed only toggle, and none of these counts as "on" or is cleared.
- The Games list loads the next 50 games by itself when its end scrolls near the view (owner request, 2026-12-05), without moving focus; "Load older games" stays as the keyboard and retry path, and loading pauses after a failure (including an empty page before the end) until it is used.
- Every board can be stepped through its moves (owner request, 2026-12-04). Under the board, four step buttons in the technical typeface, named for assistive technology "First position", "Previous move", "Next move", and "Last position" and shown as `|<`, `<`, `>`, `>|`, as in the Game Review, are disabled at either end. Once the board is clicked or focused, the left and right arrow keys, Home, and End do the same. On a page that keeps its own moves (the explorer, the playthrough, "Study this variation", the Game Review), the steps move through those; elsewhere they move through the moves played on the board.
- Move notation, clocks, and evaluations use the technical typeface and tabular numbers.
- Board controls are keyboard operable and do not rely on drag-only interaction.

### Dialogs and destructive actions

- Name every target and cascade before confirmation.
- Use explicit Cancel and action-specific confirmation labels.
- The initial focus goes to the safest useful control.
- Transaction failures state whether no changes were made.

## Interaction and motion

- Use motion only to explain state change.
- Standard transitions are `120–180ms`; avoid large spring or parallax effects.
- Honor `prefers-reduced-motion` by removing nonessential transitions and animation.
- Preserve focus after async updates and return focus to the trigger after closing overlays.
- Do not use color-only, hover-only, or pointer-only interactions.

## Required states

Every implemented view must deliberately cover the states relevant to it:

- Initial loading and subsequent refresh.
- Empty first use.
- No filter results.
- Disabled actions with reasons.
- Selected and multi-selected rows/cards.
- Recoverable upstream or engine failure.
- Offline or revoked Lichess connection.
- Long-content overflow.
- Destructive confirmation, progress, success, and rollback-safe failure.
- Keyboard focus and reduced-motion behavior.

Skeletons must match the final layout. Errors must give a useful next action without exposing secrets, tokens, stack traces, or raw engine output.

## Accessibility requirements

- WCAG AA contrast: `4.5:1` for body text and `3:1` for large text and meaningful graphical controls.
- Minimum target size: `44 × 44px`.
- Visible focus for every interactive element.
- Semantic headings in order, landmarks, form labels, table headers, and accessible names for icon controls.
- Text or icons accompany semantic color.
- Images require useful alt text when informative and empty alt text when decorative.
- The background pattern is decorative, noninteractive, and absent from the accessibility tree.

## Reference-screen interpretation

| Supplied material | Keep | Reject or replace |
|---|---|---|
| Hero dashboard | Palette, checkerboard canvas, typography, shell proportions, card rhythm. | New Game, Play Bot, Go Pro, generic Coach, invented mastery scores, global search, chat bubble. |
| Centered login | Warm surfaces, focused setup composition, wordmark treatment. | Email/password, forgot password, request access. Replace with Lichess connection and local readiness. |
| Puzzle studio | Board/panel hierarchy, warm surface layering, section typography. | Invented global puzzle ratings, competitive scores, daily challenge, image-card category tiles. By Category follows the Puzzle training view rules above. |
| Bot selection and match | Board material, notation hierarchy, control sizing. | Generated bot-selection/match UI, online play, clocks, and live insights. Explicitly approved local Stockfish training follows its own view contract. |
| Physical chess-set photos | Palette and material inspiration only. | Do not ship the photographs as runtime assets. |

Generated HTML, Tailwind classes, Material Symbols, external image URLs, and remote font links are not implementation dependencies. Stage 1 uses CSS Modules and design tokens and proposes any additional dependency before adding it.

## Content rules

- Use “Chess Tweek,” “Analysis Studio,” “Get Lichess Games,” and “Overall Games Analysis” consistently.
- Describe the product as a local-first macOS application.
- All platform-specific copy and installation guidance targets macOS.
- Do not invent a Chess Tweek rating or claim model-generated coaching.
- Never imply external live-game assistance, online play, cloud synchronization, subscription tiers, or puzzle-result submission to Lichess. Local Stockfish play is limited to explicitly approved training experiences such as the opening playthrough and Thinking Practice Guided Game; do not imply they are delivered before their implementation.
- Use realistic chess data and include at least one intentionally long value in visual tests.

## Stage 1 implementation contract

Stage 1 is complete only when:

- CSS tokens encode this document as the only design-token source.
- The original empty Dashboard, Games, Reports, Puzzles, and Admin routes and the later first-class Training and Openings routes use the checkerboard workspace consistently.
- First-run and application-shell behavior remain visually related.
- No generated out-of-scope feature appears in navigation or routes.
- Core color pairings meet the recorded contrast values.
- Keyboard focus, target sizes, long content, empty/loading/error states, and reduced motion are exercised.
- Desktop screenshots at `1280px` and `1440px` are reviewed against the canonical references.
- Responsive smoke checks at `768px` and `320px` show no uncontrolled page-level horizontal scrolling.

When a future view needs a visual rule not covered here, extend this document rather than creating a second design system.
