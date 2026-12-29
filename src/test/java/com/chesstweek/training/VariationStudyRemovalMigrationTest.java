package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Migration V71: the tables of Study this variation, the old Explorer's My games and the saved
 * playthroughs go; the games, the notes, the attempts and the other ratings stay.
 */
class VariationStudyRemovalMigrationTest {

    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    @Test
    void keepsTheGamesTheAttemptsTheNotesAndTheOtherRatings(@TempDir Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("chess-tweek.db"));
        migrate(dataSource, "70");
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
        assertThat(jdbc.update("""
                INSERT INTO training_puzzle_variation_progress (
                    account_id, category_id, phase, last_rating, last_puzzle_id, presented, updated_at_ms)
                SELECT 'owner', id, 'opening', 1500, 1, 1, 0 FROM training_puzzle_category LIMIT 1
                """)).isOne();
        jdbc.update("""
                INSERT INTO game_saved_playthrough (
                    account_id, start_fen, owner_side, plies, inaccuracies, mistakes, blunders, moves_json, saved_at_ms)
                VALUES ('owner', ?, 'white', 1, 0, 0, 0, '[]', 0)
                """, FEN);
        jdbc.update("""
                INSERT INTO training_opening_note (account_id, position_key, fen, note_text, updated_at_ms)
                VALUES ('owner', ?, ?, 'My plan', 0)
                """, FEN.replace(" 0 30", ""), FEN);
        jdbc.update("""
                UPDATE training_feature_rating SET rating = 1350, low_rating = 1100, high_rating = 1400
                WHERE feature IN ('variation_puzzles', 'tactic_patterns')
                """);

        migrate(dataSource, "71");

        assertThat(jdbc.queryForList("""
                SELECT name FROM sqlite_master
                WHERE name LIKE 'training_puzzle_variation%' OR name LIKE '%playthrough%' OR name LIKE '%masters_game%'
                   OR name LIKE '%position_index%' OR name LIKE 'game_review_game_position%'
                """, String.class)).isEmpty();
        assertThat(jdbc.queryForList("SELECT id FROM training_puzzle_attempt", Long.class)).containsExactly(7L);
        assertThat(jdbc.queryForList("SELECT note_text FROM training_opening_note", String.class))
                .containsExactly("My plan");
        assertThat(jdbc.queryForList("SELECT feature FROM training_feature_rating ORDER BY feature", String.class))
                .containsExactly("puzzles", "tactic_patterns", "woodpecker");
        assertThat(jdbc.queryForObject(
                "SELECT rating FROM training_feature_rating WHERE feature = 'tactic_patterns'", Integer.class))
                .isEqualTo(1350);
        assertThat(jdbc.queryForList("PRAGMA foreign_key_check")).isEmpty();
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
}
