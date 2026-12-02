# Guided Reasoning: the page (Stage 10B Part 1b)

Builds on Part 1a (`2026-12-02-guided-reasoning-core.md`). Scope: `docs/planning/12-thinking-practice.md`; visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`.

## Navigation and routes

Training now expands into a sub-menu, like Puzzles: **Grandmaster Thinking Method** (`#/training`, unchanged) and **Thinking Practice** (owner decision, 2026-12-02). The parent link is marked as the current section, and the open screen as the current page.

| Route | Screen |
|---|---|
| `#/training/thinking` | Thinking Practice: Guided Reasoning, with Puzzle Loop and Guided Game shown as **Planned** |
| `#/training/thinking/guided` | The routine as a recall aid, then one card per theme linking its three positions with practice counts |
| `#/training/thinking/guided/{key}` | One position: the board with the opponent's last move highlighted, and the question panel beside it |

## The position screen

- **Worked example:** the four reference steps, checked moves, the numbered reference line, and the summary. The reference's first move is drawn on the board. Opening one while connected records a view.
- **Prediction:** the given Read step, then Choose: the questions, a reasoning field, Not sure, and the move.
- **Full routine:** Read, Choose, Test, and Verify one at a time with Back and Continue. Focus moves to each new step's heading. If the move changes after Verify was answered, Commit answer stays disabled until the player confirms "I checked Verify again".
- **Drafts:** answers, the tentative move, the step, and the help used are kept in the tab's session storage per position, so leaving the page, a reconnect, or a lost session does not lose them. They are cleared when the answer is committed or the player answers again.
- **The move:** from Choose onwards, playing a move on the board marks it as the tentative move. The board returns to the position, the move is drawn as an arrow, and it is named in text as not yet committed. "Not sure of a move" is the alternative. Clear move removes it.
- **Help levels:** Full questions, Short cues, or No prompts, remembered in local storage. Show full questions restores help at any time. The attempt is started only when the answer is committed, with the most help used while answering, so lowering and then restoring help records full help. If saving fails, the retry reuses the same started attempt. Nothing is timed.
- **After commitment:** the move result in words, whether the answer was recorded as independent or assisted and why, the player's answers beside the reference for each step, the checked moves and line, and the player's own comparison per answered step. That comparison is saved separately and says it does not change the checked move result. The actions are Try another position, Review example, and Answer again.
- **Returning:** a position already answered says that a new answer counts as assisted practice and offers Show reference. The reference view takes focus and offers Answer again, Try another position, and Review example.
- **States:** loading, a failed catalog load with Retry, an unknown position, the disconnected notice on the overview and on every position (positions and worked examples stay readable; committing needs a connection; the draft is kept), and a failed save that keeps the draft. A lost session is handed to the shell.

## API change

To show moves in standard notation, the catalog adds `lastMoveSan`, references add `acceptedMovesSan` and `referenceLineSan`, and a commit returns `move` and `moveSan`. All are derived on the server from the validated UCI moves.

## Tests

- `ThinkingPractice.test.tsx`: routes, the planned modes, disconnected reading, the worked example and its recorded view, a full routine with drafts, focus, help levels, the tentative move, withheld reference until commit, the exact commit body, self-assessment, a prediction with Not sure, a draft that survives a remount, a retried save that reuses its attempt, the Verify recheck, and a failed save that keeps the draft and passes on a lost session.
- `App.test.tsx`: the Training sub-menu and its current-page marking. The Dashboard shortcut test now expects Training as the current section, with the course as the current page.
- Backend tests check the SAN fields.
