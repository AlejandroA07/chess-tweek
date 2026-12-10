# Thinking Guide: the page and Opening Readiness (Part 1)

Scope and owner decisions: `docs/planning/15-thinking-guide.md`. Visual rules: `docs/app-material/DESIGN.md`, "Thinking Guide view". This part is frontend only: every card is played through the playthrough endpoints that already exist, and nothing is saved.

## Routes

| Address | Page |
|---|---|
| `#/training/thinking-guide` | The Thinking Guide page: the four cards |
| `#/training/thinking-guide/{card}` | One card's screen; `card` is one of the four keys in `guideCards.ts`, anything else is not a route |
| `#/training`, `#/training/lessons/{key}` | The old course's addresses; replaced at once by `#/training/thinking-guide` |

## How Opening Readiness plays

- The owner chooses White (London System) or Black (Caro-Kann Defense). As Black, `POST /api/study/playthrough/reply` gives Stockfish's first move.
- Each owner move goes to `POST /api/study/playthrough/move` with `theory: false` and the quick depth, so the reply is always Stockfish's best move, never a Masters move, and the move is judged with the Game Review labels.
- The move tree, branches, stepping, take-backs, the verdict wording, the coach card, and the evaluation bar are the playthrough's own (`playthroughTree.ts`, the helpers exported from `Playthrough.tsx`).
- `guideCards.ts` holds the cards' text and the end rule. A line ends on the owner's castling move (any `O-O` or `O-O-O`) or on the owner's 10th move without castling. The server still returns Stockfish's reply to that move; it is dropped before the move enters the tree, so the line ends on the owner's move. The board takes no move at an ended position, and every earlier position can be stepped back to and played from.
- Stockfish needs the Lichess session (the endpoints check it), so the screen asks for the connection before a game.

## Shared questions and the old course's thinking

The questions panel moved out of `GuidedReasoning.tsx` into `ReasoningQuestions.tsx`. Guided Reasoning and every Thinking Guide card render the same component from `REASONING_QUESTIONS`.

By owner decision 14, the old course's thinking is kept:
- Six questions from its lessons that the list lacked are added to the shared list, so both pages show them:
  - answering a threat with an active move or a stronger threat;
  - an improving move when nothing forcing works;
  - the opponent's counter-attack on something more valuable;
  - whether the follow-up survives the best reply;
  - whether the move opens a line to the king or queen;
  - a last look before committing.
- Each card's guiding text (`guideCards.ts`) carries the rules of thumb from `docs/gm-igor-system.md` in original words. Card 3 is in three headed parts named after the old modules; card 4 is in two, Conversion and Endgame.

## Removed

- The course frontend: `TrainingCourse.tsx` and its styles and tests, `TrainingShortcut.tsx` and its styles, and `training.ts` (the course API client).
- The "n of 12 lessons completed" status lines. The Training Dashboard's Thinking Guide card says "Start with Opening Readiness" until lines can be kept (Part 2). The main Dashboard's Training card now shows the Openings Puzzles progress ("London System 12% · Caro-Kann Defense 3% done"), the one Training mode that keeps a percentage.

The course backend (`GuidedCourseController`, the content in `grandmaster-thinking-method.json`, and the progress store) is still served but no longer used by the interface. Part 4 retires it. The method exercises' Puzzle attempts in the Training Lists are kept.

## Tests

- `guideCards.test.ts`: castling in SAN, the castling end and its move number, Stockfish castling not counting, and the 10-move cap.
- `ThinkingGuide.test.tsx`: the cards page; the guidance and questions on every screen; White against Stockfish with `theory: false`; Stockfish moving first for Black; a weak move named with Stockfish's better move, taken back, and kept as a branch; the line ending on castling without Stockfish's reply; a card that cannot be played yet; the disconnected screen.
- `App.test.tsx`, `ThinkingPractice.test.tsx`, `MainDashboard.test.tsx`: the sub-menu, routes, redirects, and status lines.
