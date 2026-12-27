# Explorer

Status: **draft, waiting for the owner's approval.** Nothing here is built. It is written against `main` after #272 (the Practice positions layout) and #273 (the dark theme).

Practice positions becomes the **Explorer**: one board to move pieces freely, play against replies, ask Stockfish, and read studies and notes. It takes over what is worth keeping from the openings Explorer and from "Study this variation", which both go.

## Owner decisions (2026-12-27 and 2026-12-28)

1. Practice positions and the openings Explorer become one page in **Training**, named **Explorer**.
2. Stockfish and the most played Lichess moves are enough. Masters games, My games and the speed and rating filters go.
3. Stockfish's verdicts can be turned off. This is a switch of its own beside Autoreplay, not combined with it.
4. The owner's Lichess **studies** show at the position on the board.
5. **Wikibooks** has no switch. Its page loads when the owner clicks.

## Proposed from the discussion

The owner has seen these and asked for the spec, but has not confirmed each one.

6. "Study this variation" goes, with its main line, Masters games and puzzles. Puzzles of an opening are in Puzzles, linked from My Openings.
7. Studies have a switch.
8. Notes stay saved by themselves, one for each position, and get a list so the owner can find them again.
9. Any line can be saved as a game, also one played with every switch off.
10. The saved playthroughs are deleted with their page.

## What stays from the new layout

The board as tall as the window with the evaluation bar beside it; the moves with the verdict under its own move; going back with the arrows, keys, wheel or a click, and playing on from there; the most played Lichess moves on the left, where a click plays one; the settings box; starting from the owner's last analyzed and favorite games.

## The switches

Three switches at the top of the left column. The page remembers each choice on this computer.

| Switch | On | Off | First visit |
|---|---|---|---|
| **Autoreplay** | The opponent replies, as today | The owner moves both sides | Off |
| **Stockfish** | Verdicts and the evaluation bar | No verdict, no bar and no calculation for them | Off |
| **Studies** | The studies at this position are looked up and shown | The panel is hidden | On |

- **Stockfish with Autoreplay on** works as today: it judges the owner's move after it is played, and shows nothing about the next move.
- **Stockfish with Autoreplay off** judges the moves of both sides. It also shows its best line in the position on the board (choice A below).
- **Turning Stockfish on during a game** judges the move on the board. An earlier move without a verdict is judged when the owner goes back to it. A verdict is calculated once and kept with the game.
- **The opponent is separate.** With Autoreplay on, Stockfish still replies where no Lichess games are left, or without Lichess, even when the Stockfish switch is off. In the settings box its strength is therefore named "Opponent's strength".

## The page

- **Left:** the switches, then the most played Lichess moves.
- **Right, upper half:** the opening's name and code, then the moves with the verdict. The name comes from the bundled opening table: the last named position on the way, so it needs no internet.
- **Right, lower half,** empty today: Studies and Note, each folded to one line, such as "2 studies cover this position" and "You have a note here". Opening one shows it there, and it scrolls inside its box.
- **At the foot:** Starting position, Flip board, Save and Settings.
- **Under the board:** the owner's games, as today, and **Your notes**.

At 1280 by 720 the board and both columns fit without scrolling the page.

### Studies

- The panel lists the chapters that reach this position, by any order of moves, with the author's comment and next moves. Side lines are folded under their chapter, as in `study-side-lines.md`.
- With Autoreplay on, the line says only how many studies there are. The rest shows when it is opened, because it gives the answer away.
- **Step through this chapter** shows the chapter's moves and comments on the same board. **Back to your game** returns to where the owner was. **Go on from here** starts a new game at that position, and asks first when the current one is not saved.
- At the foot of the panel: **Read about this opening on Wikibooks**, which loads the page when clicked, and **Add a study**. Without a study here, only these two show. The Wikibooks text keeps its source, licence and link. It needs moves from the normal starting position, so it is left out elsewhere.
- With the Studies switch off, the Wikibooks link stays on a line of its own.

### Notes

- One note for each position, saved with its own button. It does not depend on saving the game, and shows whenever the position is reached, also in a reopened game.
- **Your notes** lists every note, newest first, with the opening's name and the start of its text. A click opens the board at that position.
- While a note is being written, the board does not move, as in the openings Explorer today.

### Saving

**Save** offers two choices:

- **As a game,** with an optional title. It is kept in Games → Practice Games.
- **As a repertoire,** which opens the new repertoire with these moves. It needs moves from the normal starting position.

An unsaved game is still discarded when the owner leaves. Its notes stay.

## Addresses

- `#/training/explorer`, with `/from/{fen}` and `/line/{moves}` for an exact position, and `/game/{id}` for a saved game.
- An address with a line opens the board after those moves. Going back into them and playing another move is allowed.
- My Openings and Game Review link to it. Their separate links to "Study this variation" go.
- The old addresses keep working: `#/openings/explore…` and `#/openings/study…` open the same line here, and `#/training/thinking/game…` opens the Explorer or the saved game.
- "Explorer" leaves the Openings menu and dashboard, and replaces "Practice positions" in Training.

## What goes

- The openings Explorer page, with its Masters and My games lists and its filters.
- The "Study this variation" page, its Masters main line and games, and its puzzles with their saved places and their own rating.
- "Play from here" and **Saved Playthroughs** in Games. **The saved playthroughs are deleted.** The owner said that the data so far is only for testing.

What stays because something else uses it:

- The Masters lookup on the server. Game Review uses it to find where a game left theory when Lichess is not connected.
- Stockfish's best line for one position, which repertoire training also uses.
- Notes, studies and saved Wikibooks pages, all unchanged.

## What must change underneath

- **Moves without a verdict.** Every owner move is stored with Stockfish's verdict today, and cannot be stored without one. The verdict becomes optional and can be added later, for either side. Old games keep theirs.
- **Starting from any line.** The game rules can already start from a position and moves, but the address the page calls accepts only the normal start or one of the owner's games. It will also take a position and at most 200 half-moves, checked as legal.
- **Replacing any move.** Today an opponent's move can be replaced only right after an owner's move. With both sides played by the owner, any move can be. A saved game still asks first.
- **A list of notes** for the account, which the server does not offer now.
- **Migrations** for the optional verdict, and to remove the playthroughs, the variation puzzles' tables and their rating.

Every new or changed address checks the session, the app's own origin for changes, and its input, and has tests for refused access.

## Without Lichess, internet or Stockfish

- **No Lichess:** the list says it needs Lichess, and Stockfish replies. Everything else works.
- **No internet:** saved studies, notes and Stockfish work. Wikibooks shows a saved page, or says it could not be reached.
- **No Stockfish on the Mac:** the built-in one takes over, as in `browser-stockfish.md`. If neither works, the page says so and the owner can still move both sides freely.

## Order of work

Each part leaves the app working. Removing comes last, so nothing is missing in between.

1. **The switch:** moves without a verdict, the Stockfish switch, verdicts for both sides, and replacing any move.
2. **The Explorer:** the new name and address, starting from any line, the opening's name, Save, and the links from My Openings and Game Review.
3. **Studies and notes:** the two panels, stepping through a chapter, Wikibooks and Your notes.
4. **Removal:** the old Explorer, "Study this variation" with its puzzles, and the playthroughs. The other specs and the glossary are updated to match.

Removing Openings Puzzles from Training (`feature/remove-openings-puzzles`) comes before part 4, because both change the puzzle tables.

## Choices for the owner

Each has a proposal, which is built unless the owner says otherwise.

- **A. Stockfish's best line before a move,** only with Autoreplay off. *Proposed: yes.* That is analysis, not a game, and the owner wants to see Stockfish's moves.
- **B. The first visit.** *Proposed: Autoreplay and Stockfish off,* so the page opens as an explorer. Today Autoreplay starts on.
- **C. Save as its own button.** *Proposed: yes.* It is in the settings box since #272, but would now have two choices.
- **D. Several lines side by side in one game.** *Proposed: no, as today:* playing another move earlier replaces the moves after it. Repertoires are for keeping several lines.
