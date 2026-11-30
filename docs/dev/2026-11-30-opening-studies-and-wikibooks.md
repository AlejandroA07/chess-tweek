# Study this variation, part 4b: Lichess studies and Wikibooks

Stage 10 Part 4b adds the study sources to "Study this variation" (`docs/planning/03-delivery-plan.md`, Stage 10, "Decisions (owner, 2026-11-27)"):

- public Lichess studies added by link, attached to the positions they cover;
- the Wikibooks "Chess Opening Theory" page for the line, or the nearest one before it.

Both are fetched only when the owner asks, shown with their author or credit and a link, saved only in the local database, and never committed. The approved starter list and the User-Agent come from `docs/planning/13-opening-study-sources.md` (owner decision, 2026-11-30). No dependency was added.

## Studies

- `src/main/resources/training/starter-studies.json` holds the nine approved studies as links only (id, opening, name, author). Startup fails if the list is malformed.
- Adding a study:
  - The owner adds a study by pasting a `https://lichess.org/study/{id}` link (a chapter link works too) or the 8-character id, or from the starter list ("Add" or "Add all").
  - `POST /api/study/sources` downloads `GET https://lichess.org/api/study/{id}.pgn?clocks=false&comments=true&variations=false&orientation=false`.
  - The request carries no token and the User-Agent `chess-tweek (personal local app)`.
  - Downloads run one at a time and respect a Lichess rate-limit wait. The body may be at most 3 MB and must be served as a PGN.
  - Refresh is the same call. It replaces the study only after the new export has been read.
- `StudyPgn` reads the export:
  - Each chapter's name and link come from `ChapterName` and `ChapterURL`. A chapter link that does not belong to the study falls back to the study link.
  - The author is the `Annotator` Lichess user of any chapter, preferred over free-text annotators such as "Original analysis, engine-verified".
  - Comments keep their text and line breaks. Drawing commands (`[%cal …]`) and control characters are dropped, and each comment is cut at 2,000 characters.
  - The main line is replayed for legality from the chapter's start position, including set-up positions, and cut at its first illegal move. At most 400 moves are kept.
  - Chapters in other variants are left out. At most 64 chapters are kept.
  - Checked against three real exports (not committed):
    - "Tips for London System": 8 chapters, 216 moves.
    - The ChessDojo Caro-Kann: 26 chapters.
    - Kampfschach's Caro-Kann: 64 chapters, 3,318 moves, 247 KB without variations, read in about 0.1 s.
- Owner report, 2026-12-01: "Add all" stopped at the seventh study on a Lichess rate limit. Since then:
  - A batch leaves 1.5 seconds between downloads.
  - When Lichess answers 429 to any add or refresh, the panel announces the pause once, shows a silent countdown of the server's wait, and tries the same study again, up to three times, before stopping with the study's name.
  - "Stop adding" ends a batch or a wait. The server's rate-limit wait is unchanged: no request is sent to Lichess until it is over.
- Variations are not downloaded. Lichess drops them for us. The chapter link always leads to the full study on Lichess.
- Migration V23 adds three tables, all per account:
  - `training_study`;
  - `training_study_chapter`, with the cleaned main line as JSON;
  - `training_study_position`, with each position a chapter's main line reaches, at its first ply.
- An account keeps at most 40 studies. The limit is checked and the study stored under the download lock, so two adds at once cannot pass it.
- Endpoints:
  - `GET /api/study/sources`: the starter list with "added", the saved studies, and the limit.
  - `POST /api/study/sources {link}`: same-origin.
  - `DELETE /api/study/sources/{id}`: same-origin.
  - `GET /api/study/sources/at?fen=`: up to 20 chapters at the position, each at its first ply there, with the comment and the next 6 moves. No network.
  - `GET /api/study/sources/{id}/chapters/{index}`: a chapter with each move's position and comment. No network.
- Error codes:
  - `404 study_not_found`;
  - `409 study_not_shareable` (Lichess refused the export, as it does when the author does not allow sharing);
  - `409 too_many_studies` and `409 study_empty`;
  - `429 lichess_rate_limited` with `Retry-After`;
  - `502 invalid_lichess_response` and `503 lichess_unavailable`;
  - the training codes for an invalid request and the session.

## Wikibooks

- `POST /api/study/wikibooks {from, moves}` is same-origin. It applies only to lines from the standard start, since Wikibooks pages are named by moves from the start. Any other position answers "none".
- The page for a line is found with two requests to `en.wikibooks.org/w/api.php`:
  - The first asks which prefix titles of the line exist (up to 40 moves, such as `Chess Opening Theory/1. d4/1...d5/2. Bf4`).
  - The second reads the plain text of the longest one (TextExtracts). Redirect pages, which Wikibooks uses for transpositions, are not counted, so a shorter page with text is chosen instead.
- Every query value is form-encoded, so a `+` in a check such as `Bxf7+` is not read as a space and a title cannot add parameters.
- The text is cleaned of control characters and cut at 20,000 characters. It is rendered as text, never as HTML.
- The answer, including "no page", is saved in `training_wikibooks_page` for 30 days, and kept as a stale copy while Wikibooks cannot be reached. At most 2,000 lines are kept.
- The page always shows its link and the credit "From Wikibooks, "Chess Opening Theory", by its contributors, under CC BY-SA 4.0".

## Page

- The page follows `DESIGN.md`, under "Study this variation view" and "Openings view".
- The Openings home page has the Studies panel.
- The study page adds two panels:
  - "Studies at this position", for the shown position, whatever the board shows;
  - "Wikibooks", for the variation.
- "Step through this chapter" shows the chapter on the board at the matching move, with the comment at each move.

## Tests

- Backend:
  - `StudyPgnTest`: chapters, comments (including a header line inside a comment), drawing commands, variations, a set-up position, an illegal move, another variant, a foreign chapter link, an unclosed comment, and an empty export.
  - `OpeningStudyServiceTest` (real database):
    - adding, and finding chapters at the positions they cover;
    - two chapters meeting at one position;
    - account scoping;
    - refreshing and removing;
    - each download problem keeping the saved copy;
    - the rate-limit wait sending nothing;
    - the 40-study limit;
    - the starter list.
  - `WikibooksServiceTest`: titles and URLs; the longest page found with two requests and saved; "no page" remembered and refreshed after 30 days; stale copies; text bounds.
  - `HttpSourceClientsTest`: the User-Agent with no token; study failures; the encoded Wikibooks query; page text and unexpected answers.
  - `StudySourcesControllerTest`: the list; adding from a link and each problem; validation and same-origin before the session; removal; matches and a chapter cut at its first unplayable move; Wikibooks only from the start, and its failures.
  - `DatabaseFoundationTest`: 23 migrations.
- Frontend:
  - `OpeningStudySources.test.tsx`: adding all starter studies one at a time; a failed link; a batch stopping at the first failure; removal with confirmation; chapters at the position and stepping through one with its comments; Wikibooks only on request, with retry, partial coverage, and the credit; a saved start position.

## Security checklist

- **Authorization:** every endpoint needs a connected session. Studies are stored and read per account.
- **Request forgery:** adding, refreshing, removing, and Wikibooks lookups are same-origin POST or DELETE requests.
- **Input:** links are reduced to an 8-character study id before anything else. Positions, moves, and chapter numbers are validated before the session check.
- **Outbound requests:**
  - Two fixed hosts only: `lichess.org` and `en.wikibooks.org`.
  - No token is sent.
  - Redirects are not followed.
  - Timeouts, body limits, media type checks, and strict UTF-8 decoding apply.
  - One request runs at a time, and Lichess's rate-limit wait is respected.
- **Untrusted content:** study text and Wikibooks text are bounded, cleaned, and rendered as React text, never as HTML. Moves are replayed for legality. External links come only from validated Lichess and Wikibooks URLs and open with `rel="noreferrer"`.
- **Storage:** parameterized SQL, bounded columns, and per-account limits.
- **Not applicable:** uploads, redirects, webhooks, server commands, new dependencies, and CI changes.

## Not checked live

The owner has not used it live yet. The clients were tested with mock servers; the parser was checked against three real exports.
