package com.chesstweek.puzzles.api;

import java.time.Instant;
import java.util.List;

import org.jspecify.annotations.Nullable;

/**
 * The app's one rating and the ratings the library keeps for it (docs/specs/player-rating.md). The
 * rating is the first of these that exists: the one the owner set, the best Lichess puzzle rating,
 * and {@link #DEFAULT_RATING}. The library follows it until the owner chooses a range.
 */
public interface PuzzleLevel {

    /** The rating without a Lichess rating or one of the owner's, as Lichess starts new players. */
    int DEFAULT_RATING = 1500;
    /** The ratings an owner can set. */
    int LOWEST_CHOICE = 400;
    int HIGHEST_CHOICE = 3200;
    /** Levels are multiples of this. */
    int STEP = PuzzleLibraryFilter.RATING_STEP;
    /** How far below the level its range starts, and how far above it the range ends. */
    int BELOW = 250;
    int ABOVE = 50;

    State state();

    /** The app's rating rounded down to a {@link #STEP}: where a game against Stockfish starts. */
    default int level() {
        return state().rating() / STEP * STEP;
    }

    /**
     * Brings the library to the rating when the app opens: stores it again for a new level, or
     * starts the very first download. An import the owner cancelled is never started again.
     */
    State prepare();

    /**
     * Saves the owner's current Lichess puzzle rating; only a higher one than the best changes the
     * level. A new level then stores the library again when the automatic level is on.
     */
    State ratingRead(int rating);

    /**
     * Sets the owner's own rating, which overrides every other, and lets the library follow it.
     *
     * @throws IllegalArgumentException for a rating outside the choices
     */
    State chooseRating(int rating);

    /**
     * Goes back to the current Lichess puzzle rating, even when it is below the best one, or to the
     * default. While a Lichess rating is known, the default is kept as the owner's own rating.
     *
     * @throws IllegalArgumentException for Lichess before any rating was read
     */
    State reset(Source source);

    /** Every feature that can have a rating of its own. */
    List<FeatureRating> features();

    /**
     * Sets a rating for one feature only, or null to follow the app's rating again. The library then
     * stores the feature's range too; until it has, the feature keeps the range it had.
     *
     * @throws IllegalArgumentException for a rating outside the choices
     */
    void chooseFeatureRating(PuzzleFeature feature, @Nullable Integer rating);

    /** A filter with the ranges of the features' own ratings, and no other extra range. */
    PuzzleLibraryFilter withFeatures(PuzzleLibraryFilter filter);

    /** The stored ratings that no feature uses now, from earlier ratings. */
    List<PuzzleLibraryFilter.Range> unused();

    /** Counts the Puzzles of {@link #unused} that removing would delete; those with history stay. */
    UnusedPuzzles countUnused();

    /**
     * Stores the library without {@link #unused} and then compacts the database. Without the kept
     * snapshot it is downloaded again first.
     */
    PuzzleCorpus.StartResult removeUnused();

    /**
     * The owner's choice of which Puzzles to keep. {@code automatic} turns the automatic level on
     * and replaces the filter's ratings with the level's; otherwise the filter is used as it is and
     * the level is turned off. A refused start changes neither.
     */
    PuzzleCorpus.StartResult choose(boolean automatic, PuzzleLibraryFilter filter);

    /**
     * The ratings the level of a rating keeps: the rating rounded down to a {@link #STEP}, from
     * {@link #BELOW} below it to {@link #ABOVE} above it. The upper bound is exclusive.
     */
    static PuzzleLibraryFilter.Range range(int rating) {
        int level = Math.clamp(rating / STEP * STEP,
                PuzzleLibraryFilter.MINIMUM_RATING + BELOW, PuzzleLibraryFilter.MAXIMUM_RATING - ABOVE);
        return new PuzzleLibraryFilter.Range(level - BELOW, level + ABOVE);
    }

    /**
     * The ratings one feature uses at a rating: the level's, except for Woodpecker, whose sets come
     * from the {@link #STEP} points that end 200 below the level (docs/specs/woodpecker-method.md).
     */
    static PuzzleLibraryFilter.Range range(PuzzleFeature feature, int rating) {
        PuzzleLibraryFilter.Range range = range(rating);
        return feature == PuzzleFeature.WOODPECKER
                ? new PuzzleLibraryFilter.Range(range.low(), range.low() + STEP) : range;
    }

    /** Where the app's rating comes from. */
    enum Source {
        OWNER,
        LICHESS,
        DEFAULT
    }

    /**
     * {@code rating} is the app's rating. {@code lichess} is null until Lichess gave one.
     * {@code waiting} says that the library does not have the level's range yet although the
     * automatic level is on.
     */
    record State(boolean automatic, int rating, Source source, @Nullable Rating lichess, boolean waiting) {

        public PuzzleLibraryFilter.Range range() {
            return PuzzleLevel.range(rating);
        }
    }

    /**
     * {@code rating} is the feature's own, null while it follows the app's. {@code range} is the one
     * it uses now, and {@code waiting} says that it is not the one of its rating yet.
     */
    record FeatureRating(
            PuzzleFeature feature, @Nullable Integer rating, PuzzleLibraryFilter.Range range, boolean waiting) {}

    /** {@code bytes} is an estimate. */
    record UnusedPuzzles(long puzzles, long bytes) {}

    record Rating(int best, int current, Instant checkedAt) {}
}
