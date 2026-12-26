package com.chesstweek.puzzles.api;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import org.jspecify.annotations.Nullable;

/**
 * Which Lichess Puzzles the library stores (docs/specs/puzzle-library-filter.md): every rating, or
 * a rating range, and three quality limits. {@code lowRating} is inclusive and {@code highRating}
 * exclusive, both multiples of 50; both are null for every rating. {@code extra} are the other
 * ratings stored: for features with a rating of their own, and from earlier ratings
 * (docs/specs/player-rating.md). They are kept apart from the range and from each other, lowest first.
 */
public record PuzzleLibraryFilter(
        @Nullable Integer lowRating,
        @Nullable Integer highRating,
        int maxDeviation,
        int minPopularity,
        int minPlays,
        List<Range> extra) {

    static final int MINIMUM_RATING = 100;
    static final int MAXIMUM_RATING = 4000;
    static final int RATING_STEP = 50;
    private static final Range EVERY_RATING = new Range(MINIMUM_RATING, MAXIMUM_RATING);
    /** The width of a Tactic patterns band; the last one may be narrower (owner decision 5). */
    public static final int BAND_WIDTH = 200;

    /** The complete snapshot. */
    public static final PuzzleLibraryFilter WHOLE = new PuzzleLibraryFilter(null, null, 500, -100, 0);

    public PuzzleLibraryFilter(
            @Nullable Integer lowRating, @Nullable Integer highRating, int maxDeviation, int minPopularity, int minPlays) {
        this(lowRating, highRating, maxDeviation, minPopularity, minPlays, List.of());
    }

    /** A range at Standard quality, which the first download uses. */
    public static PuzzleLibraryFilter standard(Range range) {
        return new PuzzleLibraryFilter(range.low(), range.high(), 90, 80, 200);
    }

    public PuzzleLibraryFilter {
        if ((lowRating == null) != (highRating == null)
                || (lowRating != null && !valid(new Range(lowRating, highRating)))
                || !extra.stream().allMatch(PuzzleLibraryFilter::valid)
                || maxDeviation < 0 || maxDeviation > 500
                || minPopularity < -100 || minPopularity > 100
                || minPlays < 0 || minPlays > 1_000_000) {
            throw new IllegalArgumentException("Puzzle library filter is invalid");
        }
        Range own = lowRating == null ? EVERY_RATING : new Range(lowRating, highRating);
        extra = without(joined(extra), own);
    }

    /** The same ratings as ranges that neither touch nor overlap, lowest first. */
    private static List<Range> joined(List<Range> ranges) {
        List<Range> joined = new ArrayList<>();
        for (Range range : ranges.stream().sorted(Comparator.comparingInt(Range::low)).toList()) {
            if (!joined.isEmpty() && range.low() <= joined.getLast().high()) {
                Range last = joined.removeLast();
                joined.add(new Range(last.low(), Math.max(last.high(), range.high())));
            } else {
                joined.add(range);
            }
        }
        return joined;
    }

    /** What is left of the ranges without the ratings of another. */
    private static List<Range> without(List<Range> ranges, Range removed) {
        List<Range> left = new ArrayList<>();
        for (Range range : ranges) {
            if (range.low() < Math.min(range.high(), removed.low())) {
                left.add(new Range(range.low(), Math.min(range.high(), removed.low())));
            }
            if (Math.max(range.low(), removed.high()) < range.high()) {
                left.add(new Range(Math.max(range.low(), removed.high()), range.high()));
            }
        }
        return List.copyOf(left);
    }

    /** Every rating stored, as ranges apart from each other, lowest first. */
    public List<Range> stored() {
        List<Range> all = new ArrayList<>(extra);
        all.add(range());
        return joined(all);
    }

    /** The stored ratings outside all of the given ranges. */
    public List<Range> outside(List<Range> used) {
        List<Range> left = stored();
        for (Range range : used) {
            left = without(left, range);
        }
        return left;
    }

    private static boolean valid(Range range) {
        return range.low() >= MINIMUM_RATING && range.high() <= MAXIMUM_RATING && range.low() < range.high()
                && range.low() % RATING_STEP == 0 && range.high() % RATING_STEP == 0;
    }

    /** The same filter with other extra ranges. */
    public PuzzleLibraryFilter withExtra(List<Range> ranges) {
        return new PuzzleLibraryFilter(lowRating, highRating, maxDeviation, minPopularity, minPlays, ranges);
    }

    /** Whether every Puzzle of a range that passes the quality limits is stored. */
    public boolean stores(Range range) {
        return stored().stream().anyMatch(stored -> stored.holds(range));
    }

    public boolean accepts(int rating, int deviation, int popularity, int plays) {
        return (lowRating == null || (rating >= lowRating && rating < highRating)
                        || extra.stream().anyMatch(range -> rating >= range.low() && rating < range.high()))
                && deviation <= maxDeviation && popularity >= minPopularity && plays >= minPlays;
    }

    /** Whether every Puzzle the other filter accepts is accepted by this one too. */
    public boolean covers(PuzzleLibraryFilter other) {
        return (lowRating == null || (other.lowRating != null && stores(other.range())))
                && other.extra.stream().allMatch(this::stores)
                && other.maxDeviation <= maxDeviation
                && other.minPopularity >= minPopularity && other.minPlays >= minPlays;
    }

    /** The ratings of every feature without its own: the library's range, or all a Puzzle can have. */
    public Range range() {
        return lowRating == null ? EVERY_RATING : new Range(lowRating, highRating);
    }

    /** Tactic patterns' rating bands in the library's range. */
    public List<PatternFamilies.Band> bands() {
        return bands(range());
    }

    /** Tactic patterns' rating bands in a range, from its lower end. */
    public static List<PatternFamilies.Band> bands(Range range) {
        List<PatternFamilies.Band> bands = new ArrayList<>();
        for (int low = range.low(); low < range.high(); low += BAND_WIDTH) {
            bands.add(new PatternFamilies.Band(low, Math.min(low + BAND_WIDTH, range.high())));
        }
        return List.copyOf(bands);
    }

    /** {@code low} is inclusive and {@code high} exclusive. */
    public record Range(int low, int high) {

        boolean holds(Range other) {
            return low <= other.low && high >= other.high;
        }
    }
}
