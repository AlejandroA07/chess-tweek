# Immutable analysis versions

Every analysis is stored as a new immutable version, and a side that already has a stored analysis is never analyzed again (only the missing side can be). Own Puzzles therefore always point at the analysis they came from. Overwriting in place, or recomputing saved results, would destroy reproducibility when Stockfish or its settings change.

Reopen only for a deliberate migration feature with visible versioning and owner approval.
