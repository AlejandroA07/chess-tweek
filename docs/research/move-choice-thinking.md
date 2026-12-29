# Choosing a move: forcing lines first, then multi-purpose moves

Study notes for the owner, 2026-12-20. They collect the owner's own ideas on how to think when choosing a move, a comment the owner found useful, and a video, in one order the owner can revisit and turn into features. Sources are in square brackets, such as [S1], and listed at the end. Teaching text here is in original words ([ADR 0012](../adr/0012-original-training-content.md)).

## The idea in one paragraph

On every move, first look for a forcing line and calculate it. Forcing moves (checks, captures, threats) leave the opponent few replies, so they are the cheapest lines to calculate and the most likely to decide the game. If no forcing line works, do not keep calculating: switch to a short list of principles and pick a move that does **more than one job**. A move with two purposes is usually better than a move with one, and a double attack is the forcing version of the same idea.

## The checklist, in order

Use it on every move. Steps 1 and 2 are never skipped; step 3 is only for when they find nothing.

### 1. What changed? (safety first)

- What did the opponent's last move attack, threaten, or stop defending?
- Is anything of mine hanging, or is there a check or capture against me?
- This is the "anti-blunder" check from [learning-concepts](learning-concepts.md), section 1 [B1][W1].

### 2. Is there a forcing line?

- List **all** your checks, captures, and threats, including ones that look silly [B2].
- Calculate the **most forcing** first. On each move of the line, again look for the most forcing continuation, for you and for the opponent's reply.
- **Order by how few replies the opponent has.** The fewer legal answers a move allows, the easier it is to calculate to the end. With checks, the check that leaves the king the fewest squares (or only one reply) is the first to calculate. The owner's example: if you can check the king two ways, start with the one where the king has one square, not three.
  - This is about what to *calculate first*, not which move is best. A check with more replies can still be the winning one, so it stays on the list.
- Stop a line at a quiet position you can judge (material, king safety, threats). If the line wins or holds, play it. If it fails, try the next forcing candidate.
- Name the candidates before calculating any of them, so the first idea does not hide a better one [B3].
- Before playing, check the opponent's most forcing reply to your move (blunder check) [B1].
- GM Noel Studer's video is about this step: calculating less by picking the most forcing lines and calculating them to a clear conclusion [S1].

### 3. No forcing line: choose a move that does more than one thing

The owner's quoted comment states the rule: it is a checklist. First check for forcing lines; there often is none, or none that works, and then move on to principles [S2]. Pick from these, and prefer a move that ticks two or more:

- **Develop** a piece that has not moved yet.
- **Improve the worst-placed piece.**
- **Take or control the centre.**
- **Make the king safe** (castle, keep the pawn cover).
- **Gain time**: develop or improve *with* a threat, so the opponent has to answer.
- **Restrict** the opponent: take squares from their pieces, stop their next idea (prophylaxis).
- **Prepare** your next forcing move or pawn break.

The Thinking Guide cards carried these principles per phase of the game until they were removed (#231), and the questions beside every puzzle (Guided Reasoning's until 2026-12-29) already ask "If no forcing move works, which active move improves my position?" (`frontend/src/shared/ui/questionGroups.ts`).

## Multi-purpose moves

A move is multi-purpose when one move does two jobs. The opponent can usually answer only one of them.

| Kind | What it does | Example of the idea |
|---|---|---|
| **Double attack** | Attacks two targets at once | Fork (knight, pawn, queen), discovered attack, double check, a check that also attacks a piece |
| **Defend and attack** | Parries a threat and creates one | A rook move that covers the back rank and attacks a pawn; meeting a threat with a counter-threat instead of a passive retreat |
| **Develop with tempo** | Develops and makes a threat | A knight or bishop comes out attacking a piece, so the opponent loses a move answering it |
| **Improve and prevent** | Puts a piece on a better square and takes a square from the opponent | A knight to an outpost that also stops their pawn break |
| **Trade with a reason** | Removes a defender or an attacker, or reaches a better endgame | Exchanging the piece that guards the square you want |

How to look for one:

1. After choosing a candidate, ask: **what else does this move do?** If the answer is "nothing", look for a move that does the same job plus one more.
2. When defending, first ask whether a move can defend **and** threaten. A passive defence gives the opponent a free move.
3. For a double attack, look for two loose targets (undefended pieces, the king, a mate square) that one piece could hit from a single square, then ask which piece can reach that square, ideally with check.

## Feature ideas for Chess Tweek

Effort follows the scale in [learning-concepts](learning-concepts.md): **S** is a frontend change or a small query, **M** a new endpoint or derived data plus a page, **L** new chess logic or engine workflow.

| Idea | What it trains | Reuses | Effort |
|---|---|---|---|
| **Narrowest-first hint.** In a Puzzle or Thinking Guide card, a hint lists the owner's checks and captures sorted by how many legal replies the opponent has after each. No engine needed, only the move generator. | Ordering forcing moves for calculation | Puzzle player, move generator | S |
| **Two-step checklist on the board.** The questions panel shows step 2 ("Is there a forcing line?") first; the owner answers yes and plays it, or no and the panel switches to the step 3 principles. Stockfish confirms afterwards whether a forcing win existed. | The checklist habit, and noticing missed forcing lines | Thinking Guide cards, Guided Reasoning questions, playthrough judging | M |
| **"What else does it do?" tag in Game Review.** For each owner move, list what it newly attacks, defends, develops, or controls, and flag one-job moves where Stockfish's move did more. | Spotting multi-purpose moves in own games | Game Review, `TacticDetector` | M–L |
| **Double-attack and counter-threat sets.** Pattern Family-style packages for the Lichess Themes fork, discovered attack, double check, and defensive move [W2]. | Recognising double attacks and active defence | Pattern Families ([pattern-families](../specs/pattern-families.md)), Theme categories, Training Lists | S–M |
| **Missed forcing line report.** In Game Review, count moves where a forcing win existed but the owner played a quiet move. | Self-knowledge: how often step 2 is skipped | Game Review | S–M |

## Sources

- [S1] GM Noel Studer, "How to Calculate less and find better moves", YouTube, 2025. https://www.youtube.com/watch?v=oY7vMJw_T8k. Only the title, chapters (one explained position with two tips, then five test positions) and YouTube's summary could be read; the transcript was blocked, so the video's own tips are not quoted here. Watch it and add its two tips to step 2.
- [S2] A viewer comment the owner quoted, 2026-12-20. The author and page are not recorded.
- The other video the owner mentioned, on finding moves when you do not know what to do (multi-purpose moves, development, improving a piece), is not identified yet. Add its link here when found.
- [B1], [B2], [B3], [W1]: Heisman, Hertan, Kotov, and Heisman's "Real Chess" article, as listed in [learning-concepts](learning-concepts.md).
- [W2] Lichess Puzzle Themes. https://lichess.org/training/themes
