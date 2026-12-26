package com.chesstweek.puzzles.api;

import java.time.Instant;

import org.jspecify.annotations.Nullable;

/**
 * The library's automatic level (docs/specs/puzzle-library-filter.md, decision 8): the rating range
 * the library keeps follows the owner's best Lichess puzzle rating, until the owner chooses a range.
 */
public interface PuzzleLevel {

    /** Levels are multiples of this. */
    int STEP = PuzzleLibraryFilter.RATING_STEP;
    /** How far below the level its range starts. */
    int WIDTH = 200;

    State state();

    /**
     * Saves the owner's current Lichess puzzle rating; only a higher one than the best changes the
     * level. A new level then stores the library again when the automatic level is on.
     */
    State ratingRead(int rating);

    /**
     * The owner's choice of which Puzzles to keep. {@code automatic} turns the automatic level on
     * and replaces the filter's ratings with the level's; otherwise the filter is used as it is and
     * the level is turned off. A refused start changes neither.
     *
     * @throws IllegalArgumentException for an automatic choice before any rating was read
     */
    PuzzleCorpus.StartResult choose(boolean automatic, PuzzleLibraryFilter filter);

    /** Makes the last rating read the best one, even when it is lower. */
    State useCurrentRating();

    /**
     * The ratings the level of a best rating keeps: from {@link #WIDTH} below the rating, rounded
     * down to a {@link #STEP}, up to it. The upper bound is exclusive.
     */
    static PuzzleLibraryFilter.Range range(int bestRating) {
        int level = Math.clamp(bestRating / STEP * STEP,
                PuzzleLibraryFilter.MINIMUM_RATING + WIDTH, PuzzleLibraryFilter.MAXIMUM_RATING);
        return new PuzzleLibraryFilter.Range(level - WIDTH, level);
    }

    /**
     * {@code rating} is null until Lichess gave one. {@code waiting} says that the library does not
     * have the level's range yet although the automatic level is on.
     */
    record State(boolean automatic, @Nullable Rating rating, boolean waiting) {}

    record Rating(int best, int current, Instant checkedAt) {

        public PuzzleLibraryFilter.Range range() {
            return PuzzleLevel.range(best);
        }
    }
}
