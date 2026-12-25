# Explicit owner controls and product scope

The app helps after games; it never plays or assists during them. There is no Board API, live-game stream, in-app online play, or live assistance, and no external or generative AI coaching. Expensive work starts from an explicit owner control: game retrieval and reports are never automatic. Local Stockfish play exists only in owner-approved training (playthroughs and Guided Game).

Amended 2026-12-11 by owner request: automatic analysis of the owner's moves in Chess.com games, behind an Admin switch that is off at every start, one game at a time on one low-priority thread, giving way whenever the owner uses the engine.

Amended 2026-12-25 by owner request (#228): automatic analysis is removed. Every analysis again starts from an explicit owner control, one game at a time.

Amended 2026-12-24 by owner request (#230): local Stockfish play also covers whole games on a clock, Play a game (`docs/specs/bot-games.md`). It is offline, gives no assistance during the game, and keeps no rating of the owner. Guided Game is now called Practice positions.

Out of scope: hosting or deployment, multiple users, a chatbot, Puzzle results written back to Lichess, variants other than standard chess, and a Chess Tweek rating.

Reopen when the owner starts a separately planned feature whose fair-play, permission, and resource decisions are settled from scratch.
