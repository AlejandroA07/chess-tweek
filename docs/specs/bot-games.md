# Bot games

**Play a game** was called **Play Stockfish** from 2026-12-28 and has been **Play against Stockfish** since 2026-12-29, in the section now named **Practice**. The decisions of 2026-12-29 (issue #280) are under "The page" and change decisions 3, 4 and 11.

Owner decisions of 2026-12-24 for issue #230: the Guided Game becomes **Practice positions**, and **Play a game** is a clean game against Stockfish at a chosen rating.

## Owner decisions

1. **Practice positions** is the earlier Guided Game, kept with its helpers and renamed. It became the **Explorer** on 2026-12-28 (`explorer.md`).
2. **Play a game** is a clean game against the bot, without hints or evaluation.
3. Play a game shows only the board and the clocks. The default time is 10 minutes.
4. **Resign** ends the game, as checkmate and running out of time do.
5. A finished game is stored in Games under its own source, "Bot Games", and opens in the game view with analysis, review questions and Test mode.
6. Bot games do not count in the Dashboard's Lichess and Chess.com ratings and statistics.
7. Ratings go from 400 to 3150 in steps of 50, then Full strength. Any step can be chosen. Since 2026-12-26 the first game starts at the app's rating (`player-rating.md`, "Stockfish"). The Guided Game's earlier limit of 1320 to 3190 is gone.
8. From 1350 to 3150 Stockfish limits itself with `UCI_LimitStrength` and `UCI_Elo`. From 400 to 1300 it plays at Skill Level 0 with a shorter search, and the rating is marked **estimated**. Full strength has no limit.
9. A rating is **beaten** after 5 wins in a row at it. A loss or a draw starts the count again; a resignation is a loss. Each rating has its own streak, and beating one does not mark the lower ones. The highest rating beaten is shown.
10. The bot's openings are any mix of Repertoires (one, several or all) and entries of the opening list (a whole opening or a variation), or none.
11. A chosen opening is always the one the bot plays, and the owner gets the other side. With several, each game picks one at random, and its side with it. With none, the side is random.
12. An opening's side is the side that makes the last move of its named position. A Repertoire is played from its own side.
13. The bot follows the opening only while the game is in it, matched by position, and picks at random between branches. After that Stockfish plays at the chosen rating. Moves from the opening are the same at every rating.
14. Saved Guided Games move into Games.

Issue #244 adds that both modes keep working with Stockfish alone when Lichess is not connected.

## The page

Owner decisions of 2026-12-29 for issue #280. Abort and the most common moves, also in that issue, are not built yet.

- **Left of the board:** the openings Stockfish plays, until the game begins. In the bottom corner are the Explorer's arrows, Flip board and, during a game, Resign.
- **Right of the board:** Stockfish's rating at the top, the owner's clock in the middle with the results at each rating under it, and the highest rating beaten at the foot, or 0.
- **Starting.** There is no start button: the owner's first move begins the game. The rating, the time and the openings can be changed until then.
- **Side.** The owner plays White, or Black after flipping the board. A chosen opening decides the side, and the board turns to it. During a game, flipping only turns the view.
- **Clock.** Only the owner has one. Stockfish cannot lose on time.

As built:

- A game always stands ready on the server, so Stockfish's first move is on the board before the owner begins as Black. Each new choice replaces it. It counts nowhere, and its starting time is the owner's first move.
- With several openings, the one to be played is picked when the game is set up, so the board already shows the right side.
- The arrows only look back. No move is taken back.
- A stored game keeps Stockfish's clock at the full time, because every stored move has a clock time.

## Values chosen while building

The owner can change these.

- **Weak ratings (8).** In the measurements of 2026-12-25 with Stockfish 19, Skill Level 0 alone played at about 1320, however short its search. Below 1320 the bot therefore also plays a share of random legal moves: none at 1320, 10% at 1040, 20% at 870, 35% at 640 and 60% at 300, with values in between interpolated. Each level lost to the next stronger one by 170 to 340 rating points in 1,300 to 1,700 games. These ratings come from games between engines, not against people.
- **Clock (3).** The server keeps the clock, without increment: 3, 5, 10, 15, 30 or 60 minutes for the owner. It stands still until the owner's first move and keeps running when the page is left. Waiting for Stockfish costs the owner nothing. The owner can lose on time; when Stockfish has only a king, the game is a draw.
- **One game at a time.** A game whose time ran out while the page was closed is settled when the page is next opened.
- **Length.** A game of 600 half-moves ends as a draw.
- **Results (9).** Results at each rating stay when a stored game is deleted, and a beaten rating stays beaten.
- **Stored game (5).** The opponent is "Stockfish" with the title BOT and the chosen rating (none at full strength), and the game is unrated. Bot games are in All Games and in Own Puzzles, and count in no rating.
- **Dashboard (6).** "Games stored" and "Games analyzed" count Lichess and Chess.com games only.
- **Saved Guided Games (14).** They have their own page under Games, **Practice Games**, and each opens on the Explorer's board. They are not turned into stored games: many were stopped or never finished, so they have no result to store.
- **Earlier ratings (7).** A saved game with a rating between the steps keeps it until the owner plays on, which uses the nearest step.

## Limits

- The opening list names positions. "London System" covers only the lines the list gives that name; "Indian Defense: London System" and "Queen's Pawn Game: Accelerated London System" are separate entries, found by the same search.
