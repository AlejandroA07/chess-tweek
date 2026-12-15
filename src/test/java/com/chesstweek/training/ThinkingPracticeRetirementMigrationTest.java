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
 * V45 deletes the old Guided Reasoning's records (Thinking Practice's curated positions, V27): its
 * three tables go, with their rows, and the Puzzle Library is untouched.
 */
class ThinkingPracticeRetirementMigrationTest {

    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    @Test
    void dropsEveryOldGuidedReasoningTableAndKeepsThePuzzleLibrary(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "44");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                INSERT INTO training_puzzle (
                    provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES ('lichess-puzzle-database', '4p7AO', ?, 'b1f5 c8e7 g8f7 e7f5', 'b1f5',
                          ?, 'c8e7 g8f7 e7f5', 'https://lichess.org/game4p7AO', 'CC0-1.0', 0)
                """, FEN, FEN);
        jdbc.update("""
                INSERT INTO training_thinking_attempt (
                    account_id, content_version, position_key, stage, help_level, state, started_at_ms,
                    committed_at_ms, move_uci, move_result, exercise_kind, reference_seen_before
                ) VALUES ('owner', 1, 'loose-pieces', 'full_routine', 'full', 'committed', 0,
                          1, 'c8e7', 'checked_answer', 'assisted', 0)
                """);
        jdbc.update("""
                INSERT INTO training_thinking_answer (attempt_id, step, answer_text, not_sure, self_assessment)
                VALUES (1, 'read', 'The king and bishop are loose.', 0, 'matched')
                """);
        jdbc.update("""
                INSERT INTO training_thinking_example_view (
                    account_id, content_version, position_key, views, first_viewed_at_ms, last_viewed_at_ms
                ) VALUES ('owner', 1, 'worked-example', 2, 0, 1)
                """);

        migrate(dataSource, null);

        assertThat(jdbc.queryForList(
                "SELECT name FROM sqlite_master WHERE name LIKE 'training_thinking%'", String.class)).isEmpty();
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
