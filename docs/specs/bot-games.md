# Bot games

**Play a game** was called **Play Stockfish** from 2026-12-28 and has been **Play against Stockfish** since 2026-12-29, in the section now named **Practice**. The decisions of 2026-12-29 (issue #280) are under "The page", "Abort" and "The most common moves", and change decisions 3, 4, 9 and 11. The Play button, the timer and the list of openings follow the decisions of 2026-12-30, which take the place of the start with the first move.

Owner decisions of 2026-12-24 for issue #230: the Guided Game becomes **Practice positions**, and **Play a game** is a clean game against Stockfish at a chosen rating.

## Owner decisions

1. **Practice positions** is the earlier Guided Game, kept with its helpers and renamed. It became the **Explorer** on 2026-12-28 (`explorer.md`).
2. **Play a game** is a clean game against the bot, without hints or evaluation. (Since 2026-12-30 that is a rated game; "Rated and casual".)
3. Play a game shows only the board and the clocks. The default time is 10 minutes.
4. **Resign** ends the game, as checkmate and running out of time do.
5. A finished game is stored in Games under its own source, "Bot Games", and opens in the game view with analysis, review questions and Test mode.
6. Bot games do not count in the Dashboard's Lichess and Chess.com ratings and statistics.
7. Ratings go from 400 to 3150 in steps of 50, then Full strength. Any step can be chosen. Since 2026-12-26 the first game starts at the app's rating (`player-rating.md`, "Stockfish"). The Guided Game's earlier limit of 1320 to 3190 is gone.
8. From 1350 to 3150 Stockfish limits itself with `UCI_LimitStrength` and `UCI_Elo`. From 400 to 1300 it plays at Skill Level 0 with a shorter search, and the rating is marked **estimated**. Full strength has no limit.
9. A rating is **beaten** after 5 wins in a row at it. A loss or a draw starts the count again; a resignation is a loss. Each rating has its own streak, and beating one does not mark the lower ones. The highest rating beaten is shown. (Since 2026-12-30 it is on the Practice dashboard only.)
10. The bot's openings are any mix of Repertoires (one, several or all) and entries of the opening list (a whole opening or a variation), or none.
11. A chosen opening is always the one the bot plays, and the owner gets the other side. With several, each game picks one at random, and its side with it. With none, the side is random.
12. An opening's side is the side that makes the last move of its named position. A Repertoire is played from its own side.
13. The bot follows the opening only while the game is in it, matched by position, and picks at random between branches. After that Stockfish plays at the chosen rating. Moves from the opening are the same at every rating.
14. Saved Guided Games move into Games.

Issue #244 adds that both modes keep working with Stockfish alone when Lichess is not connected.

## The page

Owner decisions of 2026-12-29 for issue #280 and of 2026-12-30.

- **Left of the board:** first Stockfish's rating with the owner's score beside it, then the openings Stockfish plays, until the game begins, and the most common moves when they are switched on.
- **Right of the board:** from the top, the moves in the Explorer's box, the timer with the Play button, the game's buttons, and in the bottom corner the Explorer's arrows, Starting position, Flip board and Settings. The timer stands level with the middle of the board. There is no highest rating beaten or table of results.
- **The rating.** Under the word "Stockfish" is a box like the timer's, only a little wider than its number. Every rating is green once it is beaten and red until then.
- **The score.** Beside the rating are the wins, the losses and the current streak of wins against it, written out of the five that beat it, such as 1/5. One win is a streak of one, and a loss or a draw ends it. It is hidden during a game and comes back when the game is over.
- **The moves.** The box with the opening's name and the moves is one component (`frontend/src/shared/chess/MovesBox.tsx`), for every board that has room for it. The Explorer and Play against Stockfish use it now.
- **Starting.** The **Play** button starts the game. It is as big as the timer, in a darker colour than the app's other filled buttons. The rating, the timer, the side and the openings can be changed until then.
- **Side.** The owner chooses White or Black, or flips the board, which is the same choice. A chosen opening decides the side, and the board turns to it. During a game, flipping only turns the view.
- **Fields.** The line round the opening search is as quiet as the one round the timer, also while it is in use.

As built:

- The rating is changed with the box's arrows or the up and down keys, in steps of 50, or chosen from the list that a click on the number opens. Full strength is written "Max".
- Before Play the board is only to look at, and nothing is set up on the server.
- With openings of both sides, the board shows White until Play, because the one to be played is picked then.
- A game the owner leaves before their first move is dropped. It counts nowhere.
- Before the owner's first move only Abort works; Draw and Resign are there but turned off.
- Draws are left out of the score. The best streak is still kept, but not shown. Ratings played before 2026-12-30 started with their streak of that day, 1 when it had any win, or 5 when it was already beaten.
- The arrows and a click on a move only look back. In a casual game **Take back** takes moves back.
- Starting position works during a game and asks what Abort asks, because leaving the game is the way back to it.

## Rated and casual

Owner decisions of 2026-12-30.

- A game is **Rated** or **Casual**, chosen above White and Black before Play. It cannot be changed during the game, so a losing game cannot be saved that way.
- A **rated** game is like a real one: no help, no move taken back, and it counts in the score.
- A **casual** game never counts: not in the score, the streak or towards beating the rating. It has no timer, can show the most common moves, and lets the owner take moves back.
- **Take back** takes the owner's last move and Stockfish's answer to it away, as often as wanted.
- **Hint** marks the piece to move. Pressed again, as **Show move**, it draws the move.

As built, for the owner to change:

- A streak longer than five is written as its number alone.
- The first game is rated. After that the page opens with the last game's mode.
- A move is taken back on the owner's own turn, also while an earlier position is on the board. As Black, Stockfish's first move stays.
- A game that is over takes no move back. Only the moves that stood are stored in Games, which labels the game Rated or Casual. Games against Stockfish stored before 2026-12-30 are all labelled Casual.
- A hint is Stockfish's best move at full strength from a quick search, whatever rating it plays at. It does not follow a chosen repertoire. There is no limit, and hints are not recorded.
- The server keeps the mode, and in a rated game refuses to take a move back or give a hint.
- A game under way that had shown the most common moves became casual, and lost its clock.

## The timer

Owner decisions of 2026-12-30.

- There is one timer: the box that counts down during a game is also where its time is set. It is only a little wider than its numbers.
- It is turned on and off with a quiet switch beside it, without a word, and is off by default. A game without it has no clock.
- Only the owner has a clock. Stockfish cannot lose on time.

As built, for the owner to change:

- The minutes are typed into the timer, from 1 to 180, or changed with its small arrows or the up and down keys. The arrows go through 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120 and 180.
- The timer is off each time the page is opened, with the last game's minutes. The next game in the same visit keeps it as it was.
- The clock starts with the owner's first move, not with Play.
- A rated game without a clock counts towards beating a rating as any other does. A casual game has no clock.
- It is stored in Games without a time control and without times, and is filed under Correspondence, as Lichess does with games without a clock. A game with a clock keeps Stockfish's at the full time, because every stored move then has a clock time.

## The openings

Owner decisions of 2026-12-30.

- The list is headed "Choose an opening for Stockfish", without further explanation.
- **Repertoires** are folded away until clicked. Under them is each opening, and under each opening its repertoires, so that an opening can hold many. They have no boxes round them.
- Repertoires, each opening and each repertoire has a checkbox. The first two choose everything under them.
- An opening's side is written "played by White" or "played by Black", never as the side the owner gets.

As built:

- A repertoire is named after its opening and told apart by its subname. One without a subname is listed as "Main repertoire".
- A checkbox shows a dash when only some of what is under it is chosen.
- What was chosen is listed under the search, with its side and a way to remove it, also while the repertoires are folded away.

## The game's buttons

Owner decisions of 2026-12-30.

- Abort, Draw and Resign are in the right column, between the Play button and the board's buttons, always in the same place. Until the game starts, Rated and Casual and then White and Black are above them. In a casual game Take back and Hint are there instead.
- They are one component for every board with a game against an opponent (`frontend/src/shared/ui/GameActions.tsx`). Play against Stockfish is the only such board now.

As built, for the owner to change:

- What cannot be used at the moment stays in its place, turned off: the three buttons before and after a game, and the side when an opening decides it.
- Each of the three asks first, in a small box over the buttons, which stay where they are (owner request, 2026-12-30). It names the button again beside Cancel. Escape or a press elsewhere cancels too.

## Draw

The owner asked for a Draw button on 2026-12-30. As built, for the owner to change:

- The owner offers a draw on their own move, after their first one. Stockfish agrees unless its quick evaluation puts it more than half a pawn ahead or it has a forced mate.
- A draw by agreement is stored in Games and counts as any other draw, so it ends the winning streak.
- A refused draw can be offered again after the next move.

## Abort

Owner decisions of 2026-12-29 for issue #280.

- **Abort** leaves a game that has started. Resign stays a loss.
- An aborted game is not stored and counts nowhere. Aborting from a losing position also ends the winning streak at that rating. It adds no loss.

As built, for the owner to change:

- **Losing** means two pawns or more behind by Stockfish's quick evaluation, or facing a forced mate.
- Stockfish judges the position only when there is a streak to lose. When the owner is losing, the page says that aborting ends the streak and asks again. The server refuses until the owner agrees.
- When Stockfish cannot judge the position, the owner can try again, or abort and let the streak end.
- A game whose time has run out is lost and cannot be aborted.

## The most common moves

Owner decisions of 2026-12-29 for issue #280.

- A switch in the settings shows the most common Lichess moves for the position, as in the Explorer. Choosing one plays it.
- They are the moves of Lichess Rapid games in the one Lichess rating group that the owner's rating is in (owner decision of 2026-12-30): 1600 to 1799 for 1632. The groups start at 0, 1000, 1200, 1400, 1600, 1800, 2000, 2200 and 2500. That is the app's one rating, and 1500 without one (`player-rating.md`). Stockfish's rating does not change them, and the Explorer keeps its own range.
- They are for casual games only, which do not count (owner decision of 2026-12-30).

As built, for the owner to change:

- In a rated game the switch is there but turned off.
- The list's title says which group it is: "Most played at 1400–1599" for 1500.
- The page remembers the switch for the next casual game.
- Looking back at an earlier move hides the list until the board is at the last move again.
- Without a Lichess connection the list says what it needs, and the game goes on.

## Values chosen while building

The owner can change these.

- **Weak ratings (8).** In the measurements of 2026-12-25 with Stockfish 19, Skill Level 0 alone played at about 1320, however short its search. Below 1320 the bot therefore also plays a share of random legal moves: none at 1320, 10% at 1040, 20% at 870, 35% at 640 and 60% at 300, with values in between interpolated. Each level lost to the next stronger one by 170 to 340 rating points in 1,300 to 1,700 games. These ratings come from games between engines, not against people.
- **Clock (3).** The server keeps the clock, without increment. It stands still until the owner's first move and keeps running when the page is left. Waiting for Stockfish costs the owner nothing. The owner can lose on time; when Stockfish has only a king, the game is a draw.
- **One game at a time.** A game whose time ran out while the page was closed is settled when the page is next opened.
- **Length.** A game of 600 half-moves ends as a draw.
- **Results (9).** Results at each rating stay when a stored game is deleted, and a beaten rating stays beaten.
- **Stored game (5).** The opponent is "Stockfish" with the title BOT and the chosen rating (none at full strength), and the owner has no rating in it. Bot games are in All Games and in Own Puzzles, and count in no rating.
- **Dashboard (6).** "Games stored" and "Games analyzed" count Lichess and Chess.com games only.
- **Saved Guided Games (14).** They have their own page under Games, **Practice Games**, and each opens on the Explorer's board. They are not turned into stored games: many were stopped or never finished, so they have no result to store.
- **Earlier ratings (7).** A saved game with a rating between the steps keeps it until the owner plays on, which uses the nearest step.

## Limits

- The opening list names positions. "London System" covers only the lines the list gives that name; "Indian Defense: London System" and "Queen's Pawn Game: Accelerated London System" are separate entries, found by the same search.
