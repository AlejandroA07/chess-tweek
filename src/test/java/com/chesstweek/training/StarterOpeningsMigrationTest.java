package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;

/** Migrations V66 and V67: the owner's notes and repertoires stay when the starter content goes and the table changes. */
class StarterOpeningsMigrationTest {

    @Test
    void keepsWhatTheOwnerHas(@TempDir Path directory) {
        var dataSource = new SQLiteDataSource();
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("chess-tweek.db"));
        migrate(dataSource, "65");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("INSERT INTO training_repertoire_seeded VALUES ('owner', 1)");
        jdbc.update("""
                INSERT INTO training_repertoire
                    (account_id, name, color, start_moves, coverage_target, created_at_ms, updated_at_ms)
                VALUES ('owner', 'London System', 'white', '', 1000, 1, 1)
                """);
        String fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        jdbc.update("INSERT INTO training_opening_note VALUES ('owner', 'a position of the owner', ?, 'My plan', 1)", fen);
        jdbc.update("INSERT INTO training_opening_note VALUES ('owner', 'a hidden starter note', ?, '', 1)", fen);

        migrate(dataSource, "66");

        assertThat(jdbc.queryForList("SELECT note_text FROM training_opening_note", String.class)).containsExactly("My plan");
        assertThat(jdbc.queryForList("SELECT name FROM training_repertoire", String.class)).containsExactly("London System");
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM sqlite_master WHERE name = 'training_repertoire_seeded'", Integer.class)).isZero();
    }

    @Test
    void keepsEveryRepertoireWithItsMovesAndTraining(@TempDir Path directory) {
        // The app enforces foreign keys, so dropping the old table would empty the ones below it.
        var config = new org.sqlite.SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("chess-tweek.db"));
        migrate(dataSource, "66");
        var jdbc = new JdbcTemplate(dataSource);
        String key = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";
        for (int id : new int[] {3, 8}) {
            jdbc.update("""
                    INSERT INTO training_repertoire
                        (id, account_id, name, color, start_moves, fixed_moves, coverage_target, created_at_ms, updated_at_ms)
                    VALUES (?, 'owner', ?, 'white', '', 'd4,Bf4', 1000, 1, 2)
                    """, id, "Repertoire " + id);
            jdbc.update("INSERT INTO training_repertoire_move VALUES (?, ?, 'd2d4', 'd4', ?, ?, 0)", id, key, key, key + " 0 1");
            jdbc.update("INSERT INTO training_repertoire_progress VALUES (?, ?, '', 2, 5, 9, 2, 1)", id, key);
            jdbc.update("""
                    INSERT INTO training_repertoire_session
                        (id, account_id, repertoire_id, stage, line, started_at_ms, updated_at_ms)
                    VALUES (?, 'owner', ?, 'pending', '', 1, 1)
                    """, id * 10, id);
            jdbc.update("INSERT INTO training_repertoire_session_retry VALUES (?, ?, '', 3)", id * 10, key);
            jdbc.update("INSERT INTO training_repertoire_answer VALUES (?, 0, ?, 1)", id * 10, key);
        }
        String[] tables = {"move", "progress", "session", "session_retry", "answer"};
        var before = new java.util.ArrayList<Object>();
        for (String table : tables) {
            before.add(jdbc.queryForList("SELECT * FROM training_repertoire_" + table));
        }

        migrate(dataSource, "67");

        for (int index = 0; index < tables.length; index++) {
            assertThat(jdbc.queryForList("SELECT * FROM training_repertoire_" + tables[index]))
                    .isEqualTo(before.get(index)).hasSize(2);
        }
        assertThat(jdbc.queryForList("SELECT id || name || subname || note || fixed_moves FROM training_repertoire", String.class))
                .containsExactly("3Repertoire 3d4,Bf4", "8Repertoire 8d4,Bf4");
        assertThat(jdbc.queryForList("SELECT name FROM sqlite_master WHERE name LIKE 'keep_%' OR name LIKE '%_new'")).isEmpty();
        assertThat(jdbc.queryForList("PRAGMA foreign_key_check")).isEmpty();
        // The tables below still belong to the repertoire.
        jdbc.update("DELETE FROM training_repertoire WHERE id = 3");
        assertThat(jdbc.queryForList("SELECT * FROM training_repertoire_answer")).hasSize(1);
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
}
