package com.chesstweek.puzzles.infrastructure;

import java.time.Instant;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.puzzles.api.PuzzleLevel.Rating;
import com.chesstweek.puzzles.application.PuzzleLevelStore;

/** The automatic level's one row (migration V56). */
@Repository
public class JdbcPuzzleLevelStore implements PuzzleLevelStore {

    private final JdbcTemplate jdbc;

    JdbcPuzzleLevelStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean automatic() {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT automatic FROM training_puzzle_level WHERE singleton = 1", Boolean.class));
    }

    @Override
    public void setAutomatic(boolean automatic) {
        jdbc.update("UPDATE training_puzzle_level SET automatic = ? WHERE singleton = 1", automatic);
    }

    @Override
    public Optional<Rating> rating() {
        return jdbc.query("""
                SELECT best_rating, current_rating, checked_at_ms FROM training_puzzle_level
                WHERE singleton = 1 AND best_rating IS NOT NULL
                """, (row, number) -> new Rating(
                        row.getInt(1), row.getInt(2), Instant.ofEpochMilli(row.getLong(3)))).stream().findFirst();
    }

    @Override
    public void saveRating(Rating rating) {
        jdbc.update("""
                UPDATE training_puzzle_level SET best_rating = ?, current_rating = ?, checked_at_ms = ?
                WHERE singleton = 1
                """, rating.best(), rating.current(), rating.checkedAt().toEpochMilli());
    }
}
