# One shared Puzzle Library

The training module owns one Puzzle Library. A Puzzle is stored once with a stable internal ID, immutable source data, classification, and provenance; collections, exercises, and training methods reference that ID and never keep a private copy. Removing a method removes its references, never the Puzzle or the account's attempt history. Lichess themes are metadata; opening families and variations are a separate hierarchy derived from the snapshot.

## Considered options

- A library per method: duplicates positions, classifications, and attempts.
- Positions embedded in each method: makes provenance refreshes invisible.
