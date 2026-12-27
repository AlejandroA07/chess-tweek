# Accessibility and keyboard navigation

Rules for issue #157 (Stage 13, part 4), applied on 2026-12-23 after a keyboard and screen-reader audit of every page. The owner chose how the board works by keyboard. The other rules follow WCAG 2.2 level AA.

## Every page

- **Skip to content** is the first Tab stop. It is out of sight until it has focus. Pressing it moves focus to the page title, past the logo and the seven menu items, and leaves the address as it was.
- Each page has one first-level heading, its title, inside the page frame, and a `main` landmark for its content.
- Headings do not skip a level. A page whose title is the only visible heading above third-level cards or messages has a hidden second-level heading over them that screen readers read ("Games lists", "Stored games", "Studies").
- Every control has a name, every focusable control shows a visible focus ring when reached by keyboard, and nothing uses a positive `tabindex`.
- A field's edge has 3:1 contrast against the page, so text fields and menus use `--color-border-strong`. Text keeps 4.5:1.

## The board

The owner's choice: **one Tab stop, and the arrow keys move between squares**.

- Tab enters the board once, at one square: where the arrow keys last left off, else the chosen piece, else the last move's target, else the bottom-left corner as shown. The next Tab leaves the board.
- While a square has focus, the arrow keys move to the next square on screen, whatever side is at the bottom, and stop at the edge. Enter or Space presses the square, as a click does: a piece first, then the square to move it to.
- The board's accessible description says so: "Arrow keys move between squares. Enter or Space picks a piece, then the square to move it to."
- A click gives focus to the board itself, not the clicked square. With the board focused, the arrow keys, Home and End step through the moves, as the step buttons under the board do.
- After a move, focus stays on the board, also where the page draws a new board for each move, as the Explorer does once the new line has loaded. The new board's Tab stop, the move's target square, takes focus if it appears within 5 seconds and nothing else has taken focus meanwhile.
- While the board takes no moves, its squares are disabled and Tab reaches the board itself instead, where the arrow keys, Home and End step through the moves.
- While the board waits, as for the opponent's reply in Practice positions or a Puzzle's next move, its squares are disabled. A square that had keyboard focus hands it to the board itself, and the board gives it back to its Tab stop once the squares take moves again, so the wait does not send focus to the top of the page. The board shows its focus ring only when Tab brought the focus, not when it takes it by itself after a click or a move (owner request, 2026-12-27).
- Escape still cancels a promotion choice.
