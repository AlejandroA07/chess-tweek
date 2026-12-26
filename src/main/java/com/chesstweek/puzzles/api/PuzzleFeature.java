package com.chesstweek.puzzles.api;

import java.util.Arrays;
import java.util.Optional;

/** The features that can have a rating of their own (docs/specs/player-rating.md, decision 1). */
public enum PuzzleFeature {
    TACTIC_PATTERNS("tactic_patterns"),
    OPENINGS_PUZZLES("openings_puzzles"),
    /** Study this variation. */
    VARIATION_PUZZLES("variation_puzzles"),
    /** New Puzzles of the Puzzles pages: random, by theme, and by opening. */
    PUZZLES("puzzles"),
    /** The Woodpecker mode; its sets use only a part of the level (docs/specs/woodpecker-method.md). */
    WOODPECKER("woodpecker");

    private final String key;

    PuzzleFeature(String key) {
        this.key = key;
    }

    public String key() {
        return key;
    }

    public static Optional<PuzzleFeature> fromKey(String key) {
        return Arrays.stream(values()).filter(feature -> feature.key.equals(key)).findFirst();
    }
}
