# Screen states

Rules for issue #157 (Stage 13, part 3), applied on 2026-12-23 after an audit of every screen that reads or changes the owner's data. The owner asked for complete loading, empty, disabled, retry and error behavior everywhere.

## Reads

- While data loads, the screen says what it is loading ("Loading the note…", "Loading…" on a card).
- An empty result is said plainly and, where it helps, says how to fill it ("No saved games yet.", "None of your studies reaches this position. Add studies on the Studies page.").
- A failed read says what could not be loaded and offers **Try again**, which reads it once more. Data already on screen stays there.
- A dashboard marks each failed card "Could not be loaded" and offers one Try again under the cards for all of them. It reads only what failed where each read is separate.
- A lost or unavailable Lichess session is not a read failure: the connection panel says so and offers its own Try again, and the cards below it are not affected. When the local account itself cannot be read, the cards' Try again loads the page again (`no-account-needed.md`, rule 1).
- A read that failed for a reason Try again cannot fix, such as a line that does not exist, offers a way back instead ("Start from the beginning").

## Changes

- A button that sends a change is disabled while the change runs, so a second press cannot send it twice. Where the wait is noticeable, its label says what is happening ("Deleting…", "Logging out…").
- A failed change says what did not happen and leaves the screen as it was, so the owner can press the button again.

## Wording

Every button that reads again says **Try again**, never "Retry".
