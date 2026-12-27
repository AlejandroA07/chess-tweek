# My Openings: the owner's opening cards

Owner decisions of 2026-12-27, for issue #233.

## Rules

1. **Openings → My Openings** shows one card for each opening the owner added. The card has the opening's name, a **Puzzles** button, and the variations saved on it, each with its own link. The links open the opening's or variation's page in Puzzles, so the cards need no puzzles of their own.
2. **Nothing is preset.** A new account has no cards. The page offers only a search, and the owner decides which openings to add.
3. **The search** covers every opening and variation of the puzzle library's Lichess categories. A variation added from the page's own search goes on the card of its opening, which is added when it is missing.
4. **A card can hold any variation,** also one that Lichess files under another opening. The London System is one case: most of its puzzles are under "Queen's Pawn Game: London System" and similar names. Which ones belong on the card is the owner's choice.
5. **Puzzles → Openings** has an Add button beside every opening and variation.
6. **Saving:** the cards belong to the local account and are stored in the database (migration V65), so a backup holds them. There can be 100 cards with 100 variations each. A card stays when the library has no puzzles for it, and says so.
7. **From an opening to the rest.** Each card and variation links to a study of the opening, the Explorer with its notes, a new repertoire, and Lichess's study search. The first three start from the opening's moves, taken from the bundled opening table. They are left out when the table has no moves for that name.
8. **No opening content comes with the app.** The starter notes, the two starter repertoires and the list of suggested studies are gone (migration V66). What the account already holds stays, including repertoires the app made earlier, and the owner can delete it.
9. **Finding studies:** the Studies page and the cards link to Lichess's study search, which the owner opens in the browser, and then pastes the link of a study. The app does not search Lichess itself: its API has no study search, and its robots.txt closes that page to programs.

The list of positions with notes that this page showed before is gone. Notes are still written and read in the Explorer. The earlier list in Puzzles (`#/puzzles/openings/mine`) leads here; what the browser had saved for it is not taken over, because it could not be told apart from the openings that list came with.

## Not decided yet

- Training → Openings Puzzles stays as it is for now. It may be removed or reworked.
- Woodpecker's Opening set still uses the London System and Caro-Kann catalogue of Openings Puzzles.
