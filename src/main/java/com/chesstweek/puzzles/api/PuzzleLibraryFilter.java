package com.chesstweek.puzzles.api;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import org.jspecify.annotations.Nullable;

/**
 * Which Lichess Puzzles the library stores (docs/specs/puzzle-library-filter.md): every rating, or
 * a rating range, and three quality limits. {@code lowRating} is inclusive and {@code highRating}
 * exclusive, both multiples of 50; both are null for every rating.
 */
public record PuzzleLibraryFilter(
        @Nullable Integer lowRating,
        @Nullable Integer highRating,
        int maxDeviation,
        int minPopularity,
        int minPlays) {

    static final int MINIMUM_RATING = 100;
    static final int MAXIMUM_RATING = 4000;
    static final int RATING_STEP = 50;
    /** The width of a Tactic patterns band; the last one may be narrower (owner decision 5). */
    public static final int BAND_WIDTH = 200;

    /** The complete snapshot. */
    public static final PuzzleLibraryFilter WHOLE = new PuzzleLibraryFilter(null, null, 500, -100, 0);

    /** A range at Standard quality, which the first download uses. */
    public static PuzzleLibraryFilter standard(Range range) {
        return new PuzzleLibraryFilter(range.low(), range.high(), 90, 80, 200);
    }

    public PuzzleLibraryFilter {
        if ((lowRating == null) != (highRating == null)
                || (lowRating != null && (lowRating < MINIMUM_RATING || highRating > MAXIMUM_RATING
                        || lowRating >= highRating
                        || lowRating % RATING_STEP != 0 || highRating % RATING_STEP != 0))
                || maxDeviation < 0 || maxDeviation > 500
                || minPopularity < -100 || minPopularity > 100
                || minPlays < 0 || minPlays > 1_000_000) {
            throw new IllegalArgumentException("Puzzle library filter is invalid");
        }
    }

    public boolean accepts(int rating, int deviation, int popularity, int plays) {
        return (lowRating == null || (rating >= lowRating && rating < highRating))
                && deviation <= maxDeviation && popularity >= minPopularity && plays >= minPlays;
    }

    /** Whether every Puzzle the other filter accepts is accepted by this one too. */
    public boolean covers(PuzzleLibraryFilter other) {
        return (lowRating == null || (other.lowRating != null
                        && other.lowRating >= lowRating && other.highRating <= highRating))
                && other.maxDeviation <= maxDeviation
                && other.minPopularity >= minPopularity && other.minPlays >= minPlays;
    }

    /** Whether both store the same ratings, whatever their quality limits. */
    public boolean sameRatings(PuzzleLibraryFilter other) {
        return Objects.equals(lowRating, other.lowRating) && Objects.equals(highRating, other.highRating);
    }

    /** The ratings every feature uses: the library's range, or every rating a Puzzle can have. */
    public Range range() {
        return lowRating == null ? new Range(MINIMUM_RATING, MAXIMUM_RATING) : new Range(lowRating, highRating);
    }

    /** Tactic patterns' rating bands, from the range's lower end. */
    public List<PatternFamilies.Band> bands() {
        Range range = range();
        List<PatternFamilies.Band> bands = new ArrayList<>();
        for (int low = range.low(); low < range.high(); low += BAND_WIDTH) {
            bands.add(new PatternFamilies.Band(low, Math.min(low + BAND_WIDTH, range.high())));
        }
        return List.copyOf(bands);
    }

    /** {@code low} is inclusive and {@code high} exclusive. */
    public record Range(int low, int high) {}
}
