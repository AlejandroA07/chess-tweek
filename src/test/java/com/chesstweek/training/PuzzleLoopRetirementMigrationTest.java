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
 * V44 deletes the retired Puzzle Loop's data (docs/specs/openings-puzzles.md, owner decision 8):
 * its five tables go, with their rows, and the Puzzle Library is untouched.
 */
class PuzzleLoopRetirementMigrationTest {

    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    @Test
    void dropsEveryPuzzleLoopTableAndKeepsThePuzzleLibrary(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "43");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                INSERT INTO training_puzzle (
                    provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES ('lichess-puzzle-database', '4p7AO', ?, 'b1f5 c8e7 g8f7 e7f5', 'b1f5',
                          ?, 'c8e7 g8f7 e7f5', 'https://lichess.org/game4p7AO', 'CC0-1.0', 0)
                """, FEN, FEN);
        jdbc.update("""
                INSERT INTO training_loop_game_position (
                    account_id, game_source, game_id, source_ply, analysis_version_id, kind, label, phase,
                    previous_fen, previous_move_uci, position_fen, accepted_uci, reference_uci,
                    game_played_at_ms, created_at_ms
                ) VALUES ('owner', 'lichess', 'game1', 30, 1, 'own_error', 'mistake', 'middlegame',
                          ?, 'b1f5', ?, 'c8e7', 'c8e7 g8f7', 0, 0)
                """, FEN, FEN);
        jdbc.update("INSERT INTO training_loop_collection (singleton, rules_version) VALUES (1, 1)");
        jdbc.update("""
                INSERT INTO training_loop_exercise (
                    account_id, source, item_id, min_rating, max_rating, exercise_kind, try_again,
                    state, next_decision, started_at_ms
                ) VALUES ('owner', 'own_puzzle', 1, 1500, 1900, 'assisted', 0, 'open', 1, 0)
                """);
        jdbc.update("""
                INSERT INTO training_loop_decision (
                    exercise_id, decision_index, help_level, move_uci, move_result, committed_at_ms
                ) VALUES (1, 0, 'full', 'c8e7', 'checked_answer', 0)
                """);
        jdbc.update("""
                INSERT INTO training_loop_answer (
                    exercise_id, decision_index, step, answer_text, not_sure, self_assessment
                ) VALUES (1, 0, 'read', 'The king and bishop are loose.', 0, 'matched')
                """);

        migrate(dataSource, null);

        assertThat(jdbc.queryForList(
                "SELECT name FROM sqlite_master WHERE name LIKE 'training_loop%'", String.class)).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle", Integer.class)).isEqualTo(1);
    }

    private static SQLiteDataSource dataSource(Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("migration.db"));
        return dataSource;
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        var configuration = Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration");
        if (target != null) {
            configuration.target(target);
        }
        configuration.load().migrate();
    }
}
