# My Openings: the owner's opening cards

Owner decisions of 2026-12-27, for issue #233.

## Rules

1. **Openings → My Openings** shows one card for each opening the owner added. The card holds only the opening's name, which opens the opening's own page (`#/openings/mine/{key}`).
2. **Nothing is preset.** A new account has no cards. The page offers only a search, and the owner decides which openings to add.
3. **The search** covers every opening and variation of the puzzle library's Lichess categories. A variation added from the page's own search goes on the card of its opening, which is added when it is missing.
4. **An opening can hold any variation,** also one that Lichess files under another opening. The London System is one case: most of its puzzles are under "Queen's Pawn Game: London System" and similar names. Which ones belong on the card is the owner's choice.
5. **Puzzles → Openings** has an Add button beside every opening and variation.
6. **Saving:** the cards belong to the local account and are stored in the database (migration V65), so a backup holds them. There can be 100 cards with 100 variations each. The connections of rule 7 are saved with them (migration V68). A card stays when the library has no puzzles for it, and says so.
7. **The opening's page** links to its puzzles and those of its variations in Puzzles, to the Explorer with its notes, and to a new repertoire. It lists the studies and repertoires connected to the opening. Only the owner connects and disconnects them; the app never guesses. A study added by its link on this page is connected at once. Refreshing a study keeps its connections, and removing a study or repertoire ends them. The Explorer and board links start from the opening's moves in the bundled opening table, and are left out when it has none.
8. **No opening content comes with the app.** The starter notes, the two starter repertoires and the list of suggested studies are gone (migration V66). What the account already holds stays, including repertoires the app made earlier, and the owner can delete it.
9. **Finding studies:** a new account's Studies page shows only a link to Lichess's studies and the field to add one by its link. An opening's page links to Lichess's study search for its name. The owner opens these in the browser and pastes the link of a study. The app does not search Lichess itself: its API has no study search, and its robots.txt closes that page to programs.

The list of positions with notes that this page showed before is gone. Notes are still written and read in the Explorer. The earlier list in Puzzles (`#/puzzles/openings/mine`) leads here; what the browser had saved for it is not taken over, because it could not be told apart from the openings that list came with.

## Training with the cards

10. **The side:** each card has the side the owner plays. Until the owner chooses, it is the side that makes the opening's last move: White in the London System, Black in the Caro-Kann Defense (migration V69).
11. **Openings Puzzles** (`openings-puzzles.md`) and **Woodpecker's Opening set** (`woodpecker-method.md`) use the openings and variations on the cards, with the owner's side to move. A new account has none there until it adds an opening.
