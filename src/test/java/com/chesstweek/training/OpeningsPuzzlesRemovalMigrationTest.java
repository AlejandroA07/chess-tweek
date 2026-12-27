package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;

/** Migration V70: Openings Puzzles' tables and rating go; the attempts and the other ratings stay. */
class OpeningsPuzzlesRemovalMigrationTest {

    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    @Test
    void keepsTheAttemptsAndTheOtherRatings(@TempDir Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("chess-tweek.db"));
        migrate(dataSource, "69");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                INSERT INTO training_puzzle (
                    id, provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES (1, 'lichess-puzzle-database', '4p7AO', ?, 'b1f5 c8e7', 'b1f5',
                          ?, 'c8e7', 'https://lichess.org/game4p7AO', 'CC0-1.0', 0)
                """, FEN, FEN);
        jdbc.update("""
                INSERT INTO training_puzzle_attempt (
                    id, account_id, puzzle_id, entry, status, next_ply, wrong_moves, hint_used,
                    revealed, fast_limit_ms, started_at_ms)
                VALUES (7, 'owner', 1, 'random', 'active', 0, 0, 0, 0, 30000, 0)
                """);
        jdbc.update("INSERT INTO training_openings_puzzle_attempt VALUES (7, 'owner', 'London_System', 'opening', 1)");
        jdbc.update("""
                UPDATE training_feature_rating SET rating = 1350, low_rating = 1100, high_rating = 1400
                WHERE feature IN ('openings_puzzles', 'variation_puzzles')
                """);

        migrate(dataSource, "70");

        assertThat(jdbc.queryForList(
                "SELECT name FROM sqlite_master WHERE name LIKE 'training_openings_puzzle%'", String.class)).isEmpty();
        assertThat(jdbc.queryForList("SELECT id FROM training_puzzle_attempt", Long.class)).containsExactly(7L);
        assertThat(jdbc.queryForList("SELECT feature FROM training_feature_rating ORDER BY feature", String.class))
                .containsExactly("puzzles", "tactic_patterns", "variation_puzzles", "woodpecker");
        assertThat(jdbc.queryForList("""
                SELECT rating || ' ' || low_rating || ' ' || high_rating FROM training_feature_rating
                WHERE feature = 'variation_puzzles'
                """, String.class)).containsExactly("1350 1100 1400");
        assertThat(jdbc.queryForList("PRAGMA foreign_key_check")).isEmpty();
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
}
