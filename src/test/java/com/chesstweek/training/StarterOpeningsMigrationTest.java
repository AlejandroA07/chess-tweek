package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;

/** Migration V66: the owner's notes and repertoires stay when the starter content goes. */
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

    private static void migrate(SQLiteDataSource dataSource, String target) {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load().migrate();
    }
}
