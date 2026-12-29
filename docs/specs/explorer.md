# Explorer

Status: **parts 1 (#274) and 2 (#276) are merged. Part 3 (#277) is merged, with the studies and notes in the right column. Part 4, the removal, is built.** The spec is written against `main` after #272 (the Practice positions layout) and #273 (the dark theme).

Practice positions becomes the **Explorer**: one board to move pieces freely, play against replies, ask Stockfish, and read studies and notes. It takes over what is worth keeping from the openings Explorer and from "Study this variation", which are both gone.

## Owner decisions (2026-12-27 and 2026-12-28)

1. Practice positions and the openings Explorer become one page in **Training**, named **Explorer**.
2. Stockfish and the most played Lichess moves are enough. Masters games, My games and the speed and rating filters go.
3. Autoreplay governs every automatic reply, from Lichess and from Stockfish. When it is off, nothing is played for the owner. Stockfish's two jobs, playing replies and giving verdicts, each have a switch too.
4. The owner's Lichess **studies** show at the position on the board.
5. **Wikibooks** has no switch. Its page loads when the owner clicks.
6. With Autoreplay off, the owner moves both sides and a verdict only says how accurate the move just played was. Stockfish never shows a best move before the owner moves.
7. On the first visit Autoreplay and the verdicts are off. After that the page remembers the choice.
8. Save has its own button.
9. Playing another move earlier in a game replaces the moves after it. Repertoires are for keeping several lines.

10. All switches are in the settings box.
11. The upper half of the left column is the most played Lichess moves. The lower half was for studies, notes and Wikibooks, or the free half of the right column, once both were tried. On 2026-12-28 the owner left the choice open to whoever builds it, and the right column was kept: the Lichess moves then have the whole left column and show without scrolling.

## Proposed from the discussion

The owner has seen these and asked for the spec, but has not confirmed each one.

12. "Study this variation" goes, with its main line, Masters games and puzzles. Puzzles of an opening are in Puzzles, linked from My Openings.
13. Studies have a switch.
14. Notes stay saved by themselves, one for each position, and get a list so the owner can find them again.
15. Any line can be saved as a game, also one played with every switch off.
16. The saved playthroughs are deleted with their page.

## What stays from the new layout

The board as tall as the window with the evaluation bar beside it; the moves with the verdict under its own move; going back with the arrows, keys, wheel or a click, and playing on from there; the most played Lichess moves on the left, where a click plays one; the settings box; starting from the owner's last analyzed and favorite games.

## The switches

Four switches in the settings box. The Autoreplay switch moves there from the left column. The page remembers each choice on this computer.

| Switch | On | Off | First visit |
|---|---|---|---|
| **Autoreplay** | The opponent replies, as today | No automatic reply of any kind; the owner moves both sides | Off |
| **Stockfish replies** | Stockfish replies where Lichess has no games left, as today | Only Lichess moves are played as replies | On |
| **Stockfish verdicts** | Verdicts and the evaluation bar | No verdict, no bar and no calculation for them | Off |
| **Studies** | The studies at this position are looked up and shown | The panel is hidden | On |

- **The Lichess list** stays visible with Autoreplay off, only to look at. A move from it is played only when the owner clicks it.
- **Verdicts with Autoreplay on** work as today: Stockfish judges the owner's move after it is played.
- **Verdicts with Autoreplay off** judge the moves of both sides, each after it is played. As today, a verdict on a weaker move names the better one. Nothing is shown about the next move.
- **Turning verdicts on during a game** judges the move on the board. An earlier move without a verdict is judged when the owner goes back to it. A verdict is calculated once and kept with the game.
- **Stockfish replies** matters only with Autoreplay on, and is greyed out otherwise. When it is off and Lichess has no games left, or is not connected, the page says so and the owner moves both sides from there. Its strength stays in the settings box, named "Opponent's strength".
- **When Stockfish cannot give a verdict** with Autoreplay off, the move stays, the page says why, and the owner can play on or ask again. With Autoreplay on, the move is not kept, as before.
- **What Stockfish would answer** to a weak move is left out with Autoreplay off, because it would be the owner's next move.
- **The list of saved games** counts the errors of the owner's own side only.
- **With all of them off** the board is for playing moves quickly, without waiting for anything.

## The page

- **Left:** the most played Lichess moves, down to the board's bottom edge.
- **Right, upper half:** the opening's name and code, then the moves with the verdict. The name comes from the bundled opening table: the last named position on the way, so it needs no internet.
- **Right, lower half:** Studies, Note and Wikibooks, each folded to one line, such as "2 studies cover this position" and "You have a note here". Opening one shows it there, and it scrolls inside its box.
- **At the foot:** Starting position, Flip board, Save and Settings.
- **Under the board:** the owner's games, as today, and **Your notes**.

At 1280 by 720 the board and both columns fit without scrolling the page.

### Studies

- The panel lists the chapters that reach this position, by any order of moves, with the author's comment and next moves. Side lines are folded under their chapter, as in `study-side-lines.md`.
- With Autoreplay on, the line says only how many studies there are. The rest shows when it is opened, because it gives the answer away.
- **Step through this chapter** shows the chapter's moves and comments on the same board. **Back to your game** returns to where the owner was. **Go on from here** starts a new game at that position, and asks first when the current one is not saved.
- At the foot of the panel: **Add a study**. Without a study here, only this shows. Refreshing and removing studies stays on the Studies page.
- **Read about this opening on Wikibooks** has its own line below Studies and loads the page when clicked, also with the Studies switch off. The text keeps its source, licence and link. It needs moves from the normal starting position, so it is left out elsewhere.

### Notes

- One note for each position, saved with its own button. It does not depend on saving the game, and shows whenever the position is reached, also in a reopened game.
- **Your notes** lists every note, newest first, with the opening's name and the start of its text. A click opens the board at that position. The bundled opening table names only some positions, so a note elsewhere is listed by its move number and the side to move. The list shows only when there is a note.
- While a note is being written, the board does not move and the page's other buttons wait, as in the openings Explorer today.

### Saving

**Save** offers two choices:

- **As a game,** with an optional title. It is kept in Games → Practice Games.
- **As a repertoire,** which opens a new repertoire that begins at the position on the board. It needs moves from the normal starting position, at most 40 half-moves.

An unsaved game is still discarded when the owner leaves. Its notes stay.

## Addresses

- `#/training/explorer`, with `/from/{fen}` and `/line/{moves}` for an exact position, and `/game/{id}` for a saved game.
- An address with a line opens the board after those moves. Going back into them and playing another move is allowed. Nothing is stored until the first other move or Save.
- My Openings and Game Review link to it. Their separate links to "Study this variation" go.
- The old addresses keep working: `#/openings/explore…` and `#/openings/study…` open the same line here, and `#/training/thinking/game…` opens the Explorer or the saved game.
- "Explorer" replaces "Practice positions" in Training. The one under Openings left its menu and dashboard with part 3 and went with part 4.
- The addresses of saved playthroughs and their page open the Dashboard, because nothing replaces them.

## What goes

- The openings Explorer page, with its Masters and My games lists and its filters.
- The "Study this variation" page, its Masters main line and games, and its puzzles with their saved places and their own rating.
- "Play from here" and **Saved Playthroughs** in Games. **The saved playthroughs are deleted.** The owner said that the data so far is only for testing.
- On the server, what only these pages used: the index of the owner's games by position, and the saved copies of Masters games. The games themselves stay.

What stays because something else uses it:

- The Masters lookup on the server. Game Review uses it to find where a game left theory when Lichess is not connected.
- Stockfish's best line for one position, which repertoire training also uses.
- Playing on against Stockfish after a repertoire line (`my-repertoires.md`, 14). It is the board "Play from here" opened, now without saving to Games.
- Notes, studies and saved Wikibooks pages, all unchanged.

## What must change underneath

- **Moves without a verdict** (part 1). Every owner move was stored with Stockfish's verdict. The verdict is now optional and can be added later, for either side. The tables already allowed this, so there is no migration, and old games keep theirs.
- **Starting from any line** (part 2). A game can start with a position and at most 200 half-moves, checked as legal. They are moves of the game: they can be judged and replaced.
- **Replacing any move** (part 1). Either side's move can be replaced, from where the game began. A saved game still asks first.
- **A list of notes** for the account, which the server does not offer now.
- **A migration** (V71) removes the playthroughs, the variation puzzles' tables and their rating, the position index and the saved Masters games.

Every new or changed address checks the session, the app's own origin for changes, and its input, and has tests for refused access.

## Without Lichess, internet or Stockfish

- **No Lichess:** the list says it needs Lichess, and Stockfish replies if its switch is on. Everything else works.
- **No internet:** saved studies, notes and Stockfish work. Wikibooks shows a saved page, or says it could not be reached.
- **No Stockfish on the Mac:** the built-in one takes over, as in `browser-stockfish.md`. If neither works, the page says so and the owner can still move both sides freely.

## Order of work

Each part leaves the app working. Removing comes last, so nothing is missing in between.

1. **The switches:** moves without a verdict, the two Stockfish switches, verdicts for both sides, and replacing any move.
2. **The Explorer:** the new name and address, starting from any line, the opening's name, Save, and the links from My Openings and Game Review.
3. **Studies and notes:** the panels, stepping through a chapter, Wikibooks and Your notes.
4. **Removal:** the old Explorer, "Study this variation" with its puzzles, and the playthroughs. The other specs and the glossary are updated to match.

Removing Openings Puzzles from Training (`feature/remove-openings-puzzles`) comes before part 4, because both change the puzzle tables.
