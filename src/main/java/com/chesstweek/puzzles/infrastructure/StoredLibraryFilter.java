package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/** The filter the stored Puzzle library was built with (migration V52). */
final class StoredLibraryFilter {

    private StoredLibraryFilter() {}

    /** The library's filter, or the whole library when none was chosen; see also {@link FeatureRanges}. */
    static PuzzleLibraryFilter current(JdbcTemplate jdbc) {
        return chosen(jdbc).orElse(PuzzleLibraryFilter.WHOLE);
    }

    static Optional<PuzzleLibraryFilter> chosen(JdbcTemplate jdbc) {
        return jdbc.query("""
                SELECT low_rating, high_rating, max_deviation, min_popularity, min_plays, extra_ranges
                FROM training_puzzle_library_filter WHERE singleton = 1
                """, (row, number) -> map(row, "")).stream().findFirst();
    }

    static void save(JdbcTemplate jdbc, PuzzleLibraryFilter filter) {
        jdbc.update("""
                INSERT INTO training_puzzle_library_filter
                    (singleton, low_rating, high_rating, max_deviation, min_popularity, min_plays, extra_ranges)
                VALUES (1, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (singleton) DO UPDATE SET
                    low_rating = excluded.low_rating, high_rating = excluded.high_rating,
                    max_deviation = excluded.max_deviation, min_popularity = excluded.min_popularity,
                    min_plays = excluded.min_plays, extra_ranges = excluded.extra_ranges
                """, filter.lowRating(), filter.highRating(), filter.maxDeviation(),
                filter.minPopularity(), filter.minPlays(), extra(filter));
    }

    /** The extra ranges as their column holds them. */
    static String extra(@Nullable PuzzleLibraryFilter filter) {
        return filter == null ? "" : filter.extra().stream()
                .map(range -> range.low() + "-" + range.high()).collect(Collectors.joining(" "));
    }

    private static List<PuzzleLibraryFilter.Range> ranges(String stored) {
        return stored.isEmpty() ? List.of() : Arrays.stream(stored.split(" "))
                .map(range -> range.split("-"))
                .map(ends -> new PuzzleLibraryFilter.Range(Integer.parseInt(ends[0]), Integer.parseInt(ends[1])))
                .toList();
    }

    /** Reads the six filter columns, whose names start with {@code prefix}. */
    static PuzzleLibraryFilter map(ResultSet row, String prefix) throws SQLException {
        return new PuzzleLibraryFilter(
                nullableInt(row, prefix + "low_rating"), nullableInt(row, prefix + "high_rating"),
                row.getInt(prefix + "max_deviation"), row.getInt(prefix + "min_popularity"),
                row.getInt(prefix + "min_plays"), ranges(row.getString(prefix + "extra_ranges")));
    }

    private static Integer nullableInt(ResultSet row, String column) throws SQLException {
        int value = row.getInt(column);
        return row.wasNull() ? null : value;
    }
}
