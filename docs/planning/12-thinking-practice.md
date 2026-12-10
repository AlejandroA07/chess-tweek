# Thinking Practice

## Owner decisions (2026-11-29)

- Add a separate view under **Training**, named **Thinking Practice**, alongside the existing Grandmaster Thinking Method course.
- Provide several ways to practise the same thinking routine so the owner can try them all. Deliver **Guided Reasoning** first, based on the learning research; then **Puzzle Loop**; then **Guided Game** against local Stockfish.
- The immediate purpose is familiarity with the questions and repeated, concrete reasoning. All three modes are untimed. Do not make speed, a countdown, or a fast-solve threshold part of this feature.
- Record the feature now and implement it after the current opening work. The ordered slices and delivery status live in `03-delivery-plan.md`.

This selects the practice feature from `10-thinking-habit-trainer-ideas.md`, informed by `11-thinking-process-practice-research.md`. It does not approve every earlier suggestion, a new course on positional judgement/planning, or a claim of automatic habits or rating improvement.

## Shared practice experience

One board remains visible with the current question beside it, or below it on narrow screens. The player can inspect the position, draw arrows, give a short explanation, and revise their answer. Provide an explicit **Not sure** response. No minimum waiting time or required paragraph length measures the quality of thinking.

The starting routine groups the existing course's ideas into four steps:

1. **Read:** What changed after the opponent's move? Am I in check? What did the move attack, uncover, stop defending, or make possible? What happens if I ignore it? There may be no immediate threat or exploitable error.
2. **Choose:** What useful move should I consider, and why? Answer urgent threats; consider checks, captures, threats, and improving moves as appropriate. Do not require an arbitrary number of candidates.
3. **Test:** After my intended move, what is the opponent's most dangerous reply, and how would I answer it? Continue analysis if the resulting position is still tactically unsettled. A candidate is tentative and can be changed.
4. **Verify:** Is the destination safe? What becomes undefended, and which lines open when my piece moves? Recheck if I change my intended move, then commit it.

Keep the wording consistent across the modes. The detailed questions are initially visible; later the player may choose short cues or try without prompts and restore help at any time. There are no mandatory unlocks. The routine's wording can be refined after the owner tries the first mode.

Distinguish the submitted reasoning, the move played, and assistance used. A correct move alone does not demonstrate that the routine was applied; advancing through question screens does not demonstrate a correct answer.

## Mode 1 — Guided Reasoning

**Replaced on 2026-12-09 (owner decision).** Guided Reasoning now practises the owner's hardest Own Puzzles: the Own Puzzles in the Hard to Solve Training List (two or more wrong moves, or a hint). It is the same Practice Session as Own Repetition's Hard to Solve, so its results move puzzles between Training Lists by the usual rules. Beside the board it lists every question to ask before a move, in groups, as a plain list to read. The board says Solved when the solution is complete and then stays open: the owner can play the position on by moving either side, and nothing more is checked or saved. The curated worked examples, predictions, and full routines below are no longer shown; their backend records and endpoints remain until a cleanup removes them (`docs/dev/2026-12-09-guided-reasoning-hard-puzzles.md`).

The original design, kept for the record:

This is the research-based starting mode: worked examples, prediction with explanation, feedback, and progressively less help. The cited studies support testing those learning techniques; they do not prove this particular app experience.

- Begin with an original worked example that shows the opponent's last move and explains the relevant board relationships and a candidate/reply line.
- Follow with a related exercise where part of the reasoning is missing. Ask the player to predict a move or reply and explain why, before revealing the reference answer.
- Let the player complete the whole routine on another position with full questions, then optionally with short cues or no prompts.
- Give feedback after each committed teaching response. In an independent check, withhold the reference answer until the whole response is committed. Record which kind of exercise it was so assisted and independent results are distinguishable.
- Allow **Review example**, **Try another position**, and returning to more help. Completion records practice, not mastery or a rating prediction.

Use a small, curated set of legal positions with original explanations and provenance. Include a threat, an opportunity, a tempting unsafe candidate, and an ordinary position without a tactical win. Determine the exact initial set and accepted board answers during this slice; validate every reference line before shipping it.

## Mode 2 — Puzzle Loop (retired 2026-12-10)

Puzzle Loop was replaced by Openings Puzzles (`14-openings-puzzles.md`, owner decision 2026-12-10). Its page, API, position collection, and data were removed (migration V41). The rules below record what it was.


- A session repeatedly presents a position, plays or shows the opponent's preceding move, and asks the shared questions before accepting the player's final move.
- Permit repeated practice over Own Puzzles and suitable shared Lichess Puzzles, keeping their provenance and source identities. Ordinary authored or completed-game positions should also be included so every decision does not announce a winning tactic. Initial selection controls and pool size are implementation details to settle with the first content set.
- Hide theme names, error severity, engine scores, solution arrows, and evaluative prompts before the response. A source identifier need not reveal the exercise's answer.
- After the reasoning and move are committed, show the supported reference explanation and line, allow local exploration, and offer **Next position**. Reapply the questions at each owner decision in a multi-move exercise.
- Use a session order without immediate accidental repeats; explicit **Try again** remains available. Leaving early never creates a successful completion.
- An empty Own Puzzle pool gives a useful next action or another available source rather than blocking the entire feature.

The loop is process practice. It must not invoke the classifying Puzzle attempt flow merely to check a move. Keep its records separate from the existing normal- and Own-Puzzle Training Lists; thinking, hints, and reference-answer review do not change their counters or categories.

## Mode 3 — Guided Game

- Play an untimed local game against Stockfish with the same routine before every owner move. The engine plays the other side automatically; after its reply, restart at **Read**.
- A game can start from the standard starting position or from any position of one of the owner's own games (owner decision, 2026-12-04). From the standard position with White, adapt the first Read prompt to the initial position rather than inventing an opponent's previous move.
- Let the player select their colour. Use the existing local engine and board capabilities, preferably shared with the opening playthrough delivered before this feature. Do not create a second engine installation or bypass its shared resource control.
- Keep engine evaluations, suggested moves, and arrows hidden while the player reasons. After committing a move, allow review of the engine's response and alternatives before continuing. The player may retain their move or retry from the reviewed position; retries must not be presented as an untouched game.
- Stockfish continues from any legal owner move. A legal alternative to the top engine move is not an illegal move or automatically a failed thinking response.
- Support stopping the session and reaching normal game-ending states. Missing, busy, canceled, or failed engine work gives a recoverable state without losing the current position or applying a stale reply twice.
- Engine playing-strength controls and saving were decided by the owner on 2026-12-03 and are recorded under Stage 10B in `03-delivery-plan.md`: a chosen target rating, every owner move judged, and games discarded by default unless the owner saves one to continue later.
- Owner decisions of 2026-12-09, recorded under Stage 10B in `03-delivery-plan.md`, change the opponent and the feedback: the opponent can play the most played Lichess Rapid replies by players rated 1400–1999 (the owner is 1500 on Lichess and aims for 1900), at a fixed rank or at random within a range of ranks, with Stockfish at the chosen rating where no games are left; every owner move is judged at once and the game goes on without Keep or Retry; any owner move can be taken back; and the most played moves are shown for the moves already played (`docs/dev/2026-12-09-guided-game-common-replies.md`). They replace the review with Keep or Retry described below. Follow-up requests the same day make it one screen: a board ready to play with Starting position and Flip board (which switches the owner's side, also mid-game), no checklist, the opponent always the most played replies with Stockfish as the fallback, and a Manual mode in which the owner chooses each reply from the Lichess list.
- Owner decisions of 2026-12-04, also recorded there, change how the mode is played: a game can start in one of the owner's last 10 analyzed or favorite games, opening just before their first mistake, from any move they step to; the routine is a checklist of its cues to tick, with nothing written and nothing required; and only an error stops the game for the review with Keep or Retry and the Game Review's coach card. A move without an error goes straight on to Stockfish's reply. This follows the research's caution against a long mandatory form on every move (`11-thinking-process-practice-research.md`, finding 5).

This is training against a local engine. It does not connect to an ongoing Lichess/chess.com game or require online playing permissions. The opening playthrough may expose evaluations immediately under its own contract; Thinking Practice withholds them until the owner commits the decision.

## Feedback and evidence limits

Use original authored explanations for curated examples and only chess facts established by validated lines or deterministic rules elsewhere. Free-text reasoning is initially self-compared with a reference, not automatically graded. Label that comparison as the player's own assessment. No language-model service or new dependency is approved.

A stored top engine line does not establish every current threat, every acceptable candidate, or the strongest reply to an arbitrary proposed move. An `allowed` tactic after an error does not by itself prove an immediate threat existed before the error. Do not generate comprehensive feedback from those fields alone. New candidate analysis belongs in the shared engine capability, with bounded work and honest unavailable/uncertain states.

The first useful observations are concrete recognition of a changed attack, a relevant predicted reply, the need for help, and independent performance on a new position. Keep self-ratings separate from objectively checked answers. No invented overall thinking score, streak, or promised habit-formation date is required.

## Implementation and acceptance contract

- Use `docs/app-material/DESIGN.md`, the existing design tokens and CSS Modules, and the shared legal chessboard. Keep the existing course accessible and its completion/progress intact.
- Keep practice progress account-scoped and durable where saved. Starting/mutating sessions and accessing private Own Puzzle evidence require the existing authorized account and same-origin protections. Validate identifiers, answer bounds, board positions and submitted moves server-side; clients cannot set the account or supply executable engine commands.
- Keep unrevealed reference answers server-side. Cross-account reads/writes, missing authorization, illegal moves, forged step transitions, duplicate submissions, and stale engine results need denied-path tests before the relevant slice is complete.
- Cover click, keyboard, drag, and accessible annotation paths. Preserve drafts while navigating within a decision, announce question/feedback changes, and provide focused loading, empty, connection, and engine-error states.
- Verify that practice does not mutate either Puzzle Training List or existing course progress, and that a displayed or remembered reference answer is not recorded as independent success.
- Manually exercise each delivered mode, including its relevant recoverable states, and run `node scripts/verify.mjs` before committing. Use a separate `feature/<topic>` branch per independently reviewed slice.
