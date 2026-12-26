package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DatabaseFoundationTest {

    private static final String OUT_OF_RANGE_RATING_CHANGE = """
            INSERT INTO game_review_game (
                account_id, source, game_id, played_at_ms, last_move_at_ms, status,
                owner_result, owner_color, owner_rating, owner_rating_change,
                opponent_kind, opponent_user_id, opponent_name, speed, rated, variant,
                moves_san, clocks_json, analysis_eligible, retrieved_at_ms
            ) VALUES (
                'ownerid', 'lichess', 'game0001', 0, 0, 'mate',
                'win', 'white', 1800, 1001,
                'user', 'opponent', 'Opponent', 'blitz', 1, 'standard',
                'e4', '[]', 1, 0
            )
            """;

    @Test
    void databaseSurvivesAnApplicationRestart(@TempDir Path temporaryDirectory) throws Exception {
        var databasePath = temporaryDirectory.resolve("runtime/chess-tweek.db");

        startAndStop(databasePath);

        try (var restarted = start(databasePath)) {
            var jdbc = restarted.getBean(JdbcTemplate.class);

            assertThat(databasePath).isRegularFile();
            assertThat(java.nio.file.Files.getPosixFilePermissions(databasePath))
                    .containsExactlyInAnyOrder(
                            PosixFilePermission.OWNER_READ,
                            PosixFilePermission.OWNER_WRITE);
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM flyway_schema_history WHERE success = 1",
                    Integer.class)).isEqualTo(58);
            // V46 added the local profile's table, and V47 when its account ID became final.
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'accounts_profile'",
                    Integer.class)).isOne();
            // V42 retired the Grandmaster Thinking Method's progress tables.
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name LIKE 'training_course_%'",
                    Integer.class)).isZero();
            // V44 retired Puzzle Loop's tables.
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name LIKE 'training_loop_%'",
                    Integer.class)).isZero();
            // V45 retired the old Guided Reasoning's tables.
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name LIKE 'training_thinking_%'",
                    Integer.class)).isZero();
            // V48 retired the pattern ladders' and the Thinking Guide's tables; the pattern index stays.
            assertThat(jdbc.queryForList(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'training_puzzle_%ladder%' "
                            + "OR name = 'training_guide_line')",
                    String.class)).containsExactly("training_puzzle_ladder_member");
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sqlite_master "
                            + "WHERE type = 'table' AND name = 'game_review_game'",
                    Integer.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM pragma_table_info('game_review_game') "
                            + "WHERE name = 'owner_rating_change' AND \"notnull\" = 0",
                    Integer.class)).isEqualTo(1);
            assertThatThrownBy(() -> jdbc.update(OUT_OF_RANGE_RATING_CHANGE))
                    .hasMessageContaining("CHECK constraint failed: owner_rating_change");
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM game_review_game", Integer.class)).isZero();
            assertThat(jdbc.queryForObject("PRAGMA foreign_keys", Integer.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("PRAGMA journal_mode", String.class)).isEqualTo("wal");
            assertThat(jdbc.queryForObject("PRAGMA synchronous", Integer.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("PRAGMA busy_timeout", Integer.class)).isEqualTo(15_000);
        }
    }

    @Test
    void refusesASymbolicLinkDatabasePath(@TempDir Path temporaryDirectory) throws Exception {
        var externalFile = java.nio.file.Files.createFile(temporaryDirectory.resolve("external.db"));
        var runtimeDirectory = java.nio.file.Files.createDirectory(temporaryDirectory.resolve("runtime"));
        var linkedDatabase = java.nio.file.Files.createSymbolicLink(
                runtimeDirectory.resolve("chess-tweek.db"), externalFile);

        // Startup must fail before a context is returned; one that starts is closed again.
        assertThatThrownBy(() -> start(linkedDatabase).close()).hasRootCauseMessage("Database path must not be a symbolic link");
    }

    @Test
    void refusesAnUnsafeExistingDirectoryWithoutChangingIt(@TempDir Path temporaryDirectory)
            throws Exception {
        var unsafePermissions = PosixFilePermissions.fromString("rwxr-xr-x");
        var existingDirectory = java.nio.file.Files.createDirectory(
                temporaryDirectory.resolve("existing"));
        java.nio.file.Files.setPosixFilePermissions(existingDirectory, unsafePermissions);

        // Startup must fail before a context is returned; one that starts is closed again.
        assertThatThrownBy(() -> start(existingDirectory.resolve("chess-tweek.db")).close()).hasRootCauseMessage("Database directory must be owner-only");

        assertThat(java.nio.file.Files.getPosixFilePermissions(existingDirectory))
                .containsExactlyInAnyOrderElementsOf(unsafePermissions);
    }

    @Test
    void aRestoreRequestedWhileRunningIsAppliedAtTheNextStart(@TempDir Path temporaryDirectory) throws Exception {
        var databasePath = BackupFixture.database(temporaryDirectory);
        String forkCount = "SELECT puzzle_count FROM training_puzzle_category "
                + "WHERE kind = 'theme' AND classification_key = 'fork'";
        int forksBefore;
        try (var running = start(databasePath)) {
            var backups = running.getBean(DatabaseBackups.class);
            var jdbc = running.getBean(JdbcTemplate.class);
            String backup = backups.create().name();
            forksBefore = jdbc.queryForObject(forkCount, Integer.class);
            jdbc.update("UPDATE accounts_profile SET display_name = 'Renamed'");
            assertThat(backups.requestRestore(backup)).isTrue();
            assertThat(running.getBean(RestoreAtStart.class).restored()).isFalse();
        }

        try (var restarted = start(databasePath)) {
            var jdbc = restarted.getBean(JdbcTemplate.class);
            assertThat(restarted.getBean(RestoreAtStart.class).restored()).isTrue();
            assertThat(jdbc.queryForObject("SELECT display_name FROM accounts_profile", String.class))
                    .isEqualTo("Owner");
            // Only the Puzzles the owner's history uses, and the built-in ones, came back; the
            // category counts were rebuilt from them, and the corpus can be downloaded again.
            String puzzle = "SELECT COUNT(*) FROM training_puzzle WHERE id = ?";
            assertThat(jdbc.queryForObject(puzzle, Integer.class, BackupFixture.ATTEMPTED)).isOne();
            assertThat(jdbc.queryForObject(puzzle, Integer.class, BackupFixture.BUILT_IN)).isOne();
            assertThat(jdbc.queryForObject(puzzle, Integer.class, BackupFixture.CORPUS_ONLY)).isZero();
            assertThat(jdbc.queryForObject(forkCount, Integer.class)).isEqualTo(forksBefore - 1);
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM training_puzzle_corpus_import", Integer.class)).isZero();
            assertThat(restarted.getBean(DatabaseBackups.class).lastRestore().orElseThrow().restored()).isTrue();
        }
    }

    private void startAndStop(Path databasePath) {
        // Closing the context simulates the application being stopped normally.
        start(databasePath).close();
    }

    private ConfigurableApplicationContext start(Path databasePath) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run(
                        "--chess-tweek.database.path=" + databasePath,
                        "--logging.level.root=OFF");
    }
}
