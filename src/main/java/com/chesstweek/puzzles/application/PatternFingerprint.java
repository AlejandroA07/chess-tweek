package com.chesstweek.puzzles.application;

import java.util.Optional;

/** A Puzzle's full pattern for one motif (empty without one), its pieces on the board, and its solution length. */
public record PatternFingerprint(Optional<String> familyKey, int pieces, int plies) {}
