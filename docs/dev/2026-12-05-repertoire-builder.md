# Repertoire builder (Stage 11)

**Viewer only (owner decision, 2026-12-06).** After deciding how the Stage 12 trainer works (`03-delivery-plan.md`, Stage 12), the owner chose that repertoire moves are never edited by hand: the trainer adds Stockfish's best move as it meets each position. Before merging, adding and removing moves, the "Add the moves I play" switch, and PGN import were removed (routes, service methods, page controls, and their error codes). What remains is a viewer: the list, creating a repertoire (name, colour, start moves), renaming, the coverage target, deleting, the board with the Lichess moves, coverage and gaps, notes, "All lines", and PGN export. The two starting repertoires keep their first moves, which are the fixed moves of Stage 12's decision 2.

Owner decisions, 2026-12-05 (the recommendations, recorded under Stage 11 in `docs/planning/03-delivery-plan.md`): named repertoires with a colour and start moves, the London System and Caro-Kann Defense created once per account, coverage from Lichess Rapid games rated 1600–1999 with a default target of 1,000 games, notes shared with the explorer, and two parts (backend, then page) on `feature/repertoire-builder`.

## Storage (migration V33)

- `training_repertoire`: account, name (unique per account, 1–80 characters), colour, start moves (UCI from the standard start, at most 40), coverage target (1–100,000,000), timestamps.
- `training_repertoire_move`: one prepared move per row, keyed by repertoire, from-position key (the explorer's key: pieces, side to move, castling, legal en passant), and UCI, with SAN, the reached position's key and FEN, and an ordinal (insertion order; the first move at a position is its main line). Storing moves by position makes transpositions free: another move order into a prepared position meets the same moves.
- `training_repertoire_seeded`: one row per account once the two starting repertoires were created, so deleting them never brings them back.
- Notes are not stored here: the repertoire uses `OpeningNotes` (`training_opening_note`).

## Rules (`RepertoireService`)

- Where the repertoire's colour is to move, the tree holds one move; any number of opponent replies. At most 50 repertoires; `MAX_MOVES` (5,000) stays for the trainer.
- **PGN reading** (shared by the Lichess study reader, `StudyPgn`, in `training.internal.pgn`; repertoires no longer import): `PgnGames` splits the text into games and reads each start position, `PgnTokens` reads movetext token by token (comments, brackets, moves, result) and turns written moves into standard SAN, and `PgnComments` cleans comments.
- **Export** (`RepertoirePgn.write`): one PGN game from the standard start (start moves first, so no FEN header), main move first and alternatives in brackets, the visible note (owner or starter) as each position's comment, written once; braces in notes become brackets. Move numbers, in the export and on the page, come from the path that reaches each position (`RepertoireGraph.after`), not from the move number stored with the position, which belongs to whichever move order stored it first.
- **Coverage**: a depth-first walk from the start, one explorer lookup per position (`OpeningExplorer.lichess`, Rapid, 1600 and 1800 groups, cached 7 days). Below the target a line is covered. At or above it, the owner's turn without a prepared move is a gap; on the opponent's turn every listed reply at or above the target without a prepared answer, and not reaching a position the repertoire holds, is a gap. Replies from different positions that reach the same position are one gap with their games added up, since preparing one answers all (review fix). The explorer lists at most 12 replies: when all 12 are listed and even the least played reaches the target, the games it leaves out are one "unlisted" gap at that position if they reach the target together (review fix). The covered percentage is the start position's games minus the gaps' games; when the check stopped early it is an upper bound, and the page says "At most n% covered so far" (review fix). The walk stops on a rate limit (with the wait), on an unreachable Lichess, or after 25 seconds or 600 positions; checking again continues quickly from the cache.

## API

All responses are `no-store`; writes are same-origin and validate their input before the session; every query is scoped to the connected account.

| Method and path | Purpose |
|---|---|
| `GET /api/repertoires` | List (creates the two starting repertoires the first time) |
| `POST /api/repertoires` | Create: name, colour, start moves |
| `GET`, `PUT`, `DELETE /api/repertoires/{id}` | One repertoire with its moves; rename and target; delete |
| `GET /api/repertoires/{id}/export` | PGN download (`application/x-chess-pgn`, attachment, `nosniff`) |
| `GET /api/repertoires/{id}/coverage` | Coverage and gaps; the Lichess token is used on the server only |

Error codes: `repertoire_not_found` (404), `repertoire_name_taken`, `too_many_repertoires` (409), `illegal_training_move`, `invalid_training_request` (400), plus the shared session codes.

## Page

`Repertoires.tsx` (`#/openings/repertoires`, `…/new/line/{uci…}`, `…/{id}[/line/{uci…}]`), described in `DESIGN.md` under "Repertoires view". A move played on the board only explores; the explorer table uses the coverage games and marks each move as Your move, Prepared, Gap, or Below target. The Openings Dashboard gained a fourth card and the sub-menu a fourth entry; the explorer offers "New repertoire from here". The page loads its data in `useBuilderData`; `repertoireApi.ts` validates responses with the shared `jsonChecks.ts`, and `positionKey` lives in `boardPosition.ts`, shared with the study page.

Beyond the Stage 11 list, and kept: renaming a repertoire and the Repertoire column in the move table.

## Security checklist

Authorization: every endpoint requires the connected session and scopes every store query by account (cross-account reads and writes tested). Input: ids, start moves (UCI), names, and targets are validated before the session; the editing and import routes no longer exist (tested to return 404). Output: notes and comments are shown as text, never HTML; the export is a download with `nosniff`. Secrets: the Lichess token reaches only the explorer client on the server (tested that it is absent from the response). Upstream: coverage uses the existing cached, serialized, rate-limit-aware explorer and stops at a limit. No new dependency, redirect, webhook, command, or file-system path.

## Checks

- `node scripts/verify.mjs` passes. Tests cover one gap for replies into one position, the unlisted-replies gap, path-based move numbers, the export with visible notes only, the "At most" wording, the viewer never sending a write when a move is played, and the shared PGN reader (`PgnReaderTest`).
- The packaged jar started on a temporary database: migration 33 applied; `/api/repertoires` and the coverage endpoint return 401 without a session; a cross-site write returns 403.
- The page was rendered in a browser against simulated answers (the Lichess login cannot be automated): the board view with coverage, gaps, and the move table, and the list with the new-repertoire form.
- Not yet checked live: everything against the owner's real Lichess session and data (the owner check in the delivery plan).

## Known limitations

- The explorer lists at most 12 replies per position. Replies it leaves out are reported together as one unlisted gap, not by name.
- Other API clients in `frontend/src` still carry their own copies of the JSON checks; only the repertoire client uses `jsonChecks.ts` so far.
- Coverage is not saved; it is checked on request.
- Stage 12 (training) is not part of this stage.
