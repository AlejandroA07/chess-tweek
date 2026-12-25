package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/** The filter the stored Puzzle library was built with (migration V52). */
final class StoredLibraryFilter {

    private StoredLibraryFilter() {}

    /** The filter whose ranges the features use; the whole library when none was chosen. */
    static PuzzleLibraryFilter current(JdbcTemplate jdbc) {
        return chosen(jdbc).orElse(PuzzleLibraryFilter.WHOLE);
    }

    static Optional<PuzzleLibraryFilter> chosen(JdbcTemplate jdbc) {
        return jdbc.query("""
                SELECT low_rating, high_rating, max_deviation, min_popularity, min_plays
                FROM training_puzzle_library_filter WHERE singleton = 1
                """, (row, number) -> map(row, "")).stream().findFirst();
    }

    static void save(JdbcTemplate jdbc, PuzzleLibraryFilter filter) {
        jdbc.update("""
                INSERT INTO training_puzzle_library_filter
                    (singleton, low_rating, high_rating, max_deviation, min_popularity, min_plays)
                VALUES (1, ?, ?, ?, ?, ?)
                ON CONFLICT (singleton) DO UPDATE SET
                    low_rating = excluded.low_rating, high_rating = excluded.high_rating,
                    max_deviation = excluded.max_deviation, min_popularity = excluded.min_popularity,
                    min_plays = excluded.min_plays
                """, filter.lowRating(), filter.highRating(), filter.maxDeviation(),
                filter.minPopularity(), filter.minPlays());
    }

    /** Reads the five filter columns, whose names start with {@code prefix}. */
    static PuzzleLibraryFilter map(ResultSet row, String prefix) throws SQLException {
        return new PuzzleLibraryFilter(
                nullableInt(row, prefix + "low_rating"), nullableInt(row, prefix + "high_rating"),
                row.getInt(prefix + "max_deviation"), row.getInt(prefix + "min_popularity"),
                row.getInt(prefix + "min_plays"));
    }

    private static Integer nullableInt(ResultSet row, String column) throws SQLException {
        int value = row.getInt(column);
        return row.wasNull() ? null : value;
    }
}
