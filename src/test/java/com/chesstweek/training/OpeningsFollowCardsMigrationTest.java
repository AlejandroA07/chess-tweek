package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;

/** Migration V69: cards, repertoires and Woodpecker sets stay when the old trainer's tables go. */
class OpeningsFollowCardsMigrationTest {

    @Test
    void keepsCardsRepertoiresAndSets(@TempDir Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("chess-tweek.db"));
        migrate(dataSource, "68");
        var jdbc = new JdbcTemplate(dataSource);
        String position = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";
        jdbc.update("INSERT INTO training_opening_card VALUES ('owner', 'Italian_Game', 'Italian Game', 0)");
        jdbc.update("""
                INSERT INTO training_repertoire
                    (id, account_id, name, color, start_moves, fixed_moves, coverage_target, created_at_ms, updated_at_ms)
                VALUES (3, 'owner', 'London System', 'white', '', 'd4,Bf4', 1000, 1, 2)
                """);
        jdbc.update("INSERT INTO training_repertoire_move VALUES (3, ?, 'd2d4', 'd4', ?, ?, 0)",
                position, position, position + " 0 1");
        jdbc.update("INSERT INTO training_repertoire_progress VALUES (3, ?, '', 2, 5, 9, 2, 1)", position);
        jdbc.update("""
                INSERT INTO training_repertoire_session (id, account_id, repertoire_id, stage, line, started_at_ms, updated_at_ms)
                VALUES (30, 'owner', 3, 'pending', '', 1, 1)
                """);
        jdbc.update("INSERT INTO training_repertoire_session_retry VALUES (30, ?, '', 3)", position);
        jdbc.update("INSERT INTO training_repertoire_answer VALUES (30, 0, ?, 1)", position);
        jdbc.update("""
                INSERT INTO training_woodpecker_set (id, account_id, kind, low_rating, high_rating, size, created_at_ms)
                VALUES (1, 'owner', 'opening', 1400, 1450, 3, 1)
                """);
        for (int id = 1; id <= 3; id++) {
            jdbc.update("""
                    INSERT INTO training_puzzle (
                        id, provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                        position_fen, solution_uci, game_url, license, created_at_ms
                    ) VALUES (?, 'lichess-puzzle-database', ?, ?, 'e2e4 e7e5', 'e2e4', ?, 'e7e5', ?, 'CC0-1.0', 0)
                    """, id, "a000" + id, position + " 0 1", position + " 0 1", "https://lichess.org/training/a000" + id);
        }
        jdbc.update("INSERT INTO training_woodpecker_puzzle VALUES (1, 1, 1, 'london'), (1, 2, 2, 'caro-kann'), (1, 3, 3, 'fork')");

        migrate(dataSource, "69");

        assertThat(jdbc.queryForList("SELECT opening_key FROM training_opening_card WHERE side IS NULL", String.class))
                .containsExactly("Italian_Game");
        assertThat(jdbc.queryForList("SELECT name FROM training_repertoire", String.class)).containsExactly("London System");
        assertThat(jdbc.queryForList("SELECT uci FROM training_repertoire_move", String.class)).containsExactly("d2d4");
        assertThat(jdbc.queryForList("SELECT picked_for FROM training_woodpecker_puzzle ORDER BY position", String.class))
                .containsExactly("London System", "Caro-Kann Defense", "fork");
        assertThat(jdbc.queryForList("""
                SELECT name FROM sqlite_master
                WHERE type = 'table' AND name LIKE 'training_repertoire%' ORDER BY name
                """, String.class)).containsExactly("training_repertoire", "training_repertoire_move");
        assertThat(jdbc.queryForList("PRAGMA foreign_key_check")).isEmpty();
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
}
