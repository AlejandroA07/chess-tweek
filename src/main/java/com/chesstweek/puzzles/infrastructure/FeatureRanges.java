package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter.Range;
import com.chesstweek.puzzles.application.PuzzleLevelStore.Feature;

/**
 * The rating range each feature uses (docs/specs/player-rating.md, migration V61): its own, or the
 * library's. It changes only together with the packages built from it, in {@link #apply}.
 */
final class FeatureRanges {

    private FeatureRanges() {}

    /** Every feature, in the order of {@link PuzzleFeature}. */
    static List<Feature> stored(JdbcTemplate jdbc) {
        Map<PuzzleFeature, Feature> features = new EnumMap<>(PuzzleFeature.class);
        jdbc.query("SELECT feature, rating, low_rating, high_rating FROM training_feature_rating",
                (row, number) -> map(row)).forEach(feature -> features.put(feature.feature(), feature));
        return Arrays.stream(PuzzleFeature.values())
                .map(feature -> features.getOrDefault(feature, new Feature(feature, null, null)))
                .toList();
    }

    private static Feature map(ResultSet row) throws SQLException {
        int rating = row.getInt(2);
        Integer own = row.wasNull() ? null : Integer.valueOf(rating);
        int low = row.getInt(3);
        Range range = row.wasNull() ? null : new Range(low, row.getInt(4));
        return new Feature(PuzzleFeature.fromKey(row.getString(1)).orElseThrow(), own, range);
    }

    /** The range the feature's packages have. */
    static Range current(JdbcTemplate jdbc, PuzzleFeature feature) {
        return own(jdbc, feature).orElseGet(() -> StoredLibraryFilter.current(jdbc).range());
    }

    private static Optional<Range> own(JdbcTemplate jdbc, PuzzleFeature feature) {
        return Optional.ofNullable(stored(jdbc).get(feature.ordinal()).range());
    }

    /**
     * The ratings new Puzzles of the Puzzles pages come from, or empty for everything stored: a
     * library without extra ranges holds only Puzzles of its own range and those with history.
     */
    static Optional<Range> puzzles(JdbcTemplate jdbc) {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        return own(jdbc, PuzzleFeature.PUZZLES)
                .or(() -> filter.extra().isEmpty() ? Optional.empty() : Optional.of(filter.range()));
    }

    static Map<PuzzleFeature, Range> all(JdbcTemplate jdbc) {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        Map<PuzzleFeature, Range> ranges = new EnumMap<>(PuzzleFeature.class);
        for (Feature feature : stored(jdbc)) {
            ranges.put(feature.feature(), feature.range() == null ? filter.range() : feature.range());
        }
        return ranges;
    }

    /** The ranges the features would have in a library stored through a filter. */
    static Map<PuzzleFeature, Range> after(JdbcTemplate jdbc, PuzzleLibraryFilter filter) {
        Map<PuzzleFeature, Range> ranges = new EnumMap<>(PuzzleFeature.class);
        for (Feature feature : stored(jdbc)) {
            ranges.put(feature.feature(), usable(feature, filter).orElse(filter.range()));
        }
        return ranges;
    }

    /** Gives every feature the range of its own rating, or the library's when the filter lacks it. */
    static void apply(JdbcTemplate jdbc, PuzzleLibraryFilter filter) {
        for (Feature feature : stored(jdbc)) {
            Range range = usable(feature, filter).orElse(null);
            jdbc.update("UPDATE training_feature_rating SET low_rating = ?, high_rating = ? WHERE feature = ?",
                    range == null ? null : range.low(), range == null ? null : range.high(), feature.feature().key());
        }
    }

    private static Optional<Range> usable(Feature feature, PuzzleLibraryFilter filter) {
        return Optional.ofNullable(feature.wanted()).filter(filter::stores);
    }
}
