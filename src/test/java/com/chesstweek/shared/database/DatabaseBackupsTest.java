package com.chesstweek.shared.database;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DatabaseBackupsTest {

    @TempDir
    Path directory;

    private final MovingClock clock = new MovingClock();

    @Test
    void aBackupKeepsThePuzzlesOfAWoodpeckerSet() throws Exception {
        Path database = BackupFixture.database(directory);
        BackupFixture.execute(database, """
                INSERT INTO training_woodpecker_set (id, account_id, kind, low_rating, high_rating, size, created_at_ms)
                VALUES (1, 'profile1', 'mixed', 1500, 1550, 1, 0)
                """);
        BackupFixture.execute(database, "INSERT INTO training_woodpecker_puzzle VALUES (1, 1, "
                + BackupFixture.CORPUS_ONLY + ", 'fork')");

        Path file = directory.resolve("backups").resolve(backups(database).create().name());

        assertThat(ids(file, "SELECT puzzle_id FROM training_puzzle_current")).containsExactlyInAnyOrder(
                BackupFixture.ATTEMPTED, BackupFixture.BUILT_IN, BackupFixture.CORPUS_ONLY);
        assertThat(ids(file, "SELECT puzzle_id FROM training_woodpecker_puzzle"))
                .containsExactly(BackupFixture.CORPUS_ONLY);
    }

    @Test
    void aBackupKeepsTheOwnersDataAndOnlyTheCorpusPuzzlesItUses() throws Exception {
        Path database = BackupFixture.database(directory);
        DatabaseBackups backups = backups(database);

        DatabaseBackups.Backup backup = backups.create();
        Path file = directory.resolve("backups").resolve(backup.name());

        assertThat(backup.name()).matches("chess-tweek-\\d{8}T\\d{9}Z\\.db");
        assertThat(Files.getPosixFilePermissions(file)).isEqualTo(PosixFilePermissions.fromString("rw-------"));
        assertThat(Files.getPosixFilePermissions(file.getParent())).isEqualTo(PosixFilePermissions.fromString("rwx------"));
        assertThat(BackupFixture.count(file, "SELECT COUNT(*) FROM accounts_profile")).isOne();
        assertThat(BackupFixture.count(file, "SELECT COUNT(*) FROM training_puzzle_attempt")).isOne();
        assertThat(ids(file, "SELECT id FROM training_puzzle"))
                .containsExactlyInAnyOrder(BackupFixture.ATTEMPTED, BackupFixture.BUILT_IN);
        assertThat(ids(file, "SELECT puzzle_id FROM training_puzzle_current"))
                .containsExactlyInAnyOrder(BackupFixture.ATTEMPTED, BackupFixture.BUILT_IN);
        // The next corpus download takes the kept observations over.
        assertThat(BackupFixture.count(file,
                "SELECT COUNT(*) FROM training_puzzle_current WHERE corpus_import_id IS NOT NULL")).isZero();
        assertThat(ids(file, "SELECT puzzle_id FROM training_puzzle_category_member"))
                .containsExactlyInAnyOrder(BackupFixture.ATTEMPTED, BackupFixture.BUILT_IN);
        assertThat(BackupFixture.count(file, "SELECT COUNT(*) FROM training_puzzle_corpus_import")).isZero();
        assertThat(BackupFixture.count(file, "SELECT COUNT(*) FROM training_puzzle_ladder_member")).isZero();
        // The same schema, history and sequences as the live database.
        for (String query : List.of(
                "SELECT COUNT(*) FROM sqlite_master",
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger'",
                "SELECT COUNT(*) FROM flyway_schema_history",
                "SELECT SUM(seq) FROM sqlite_sequence",
                "SELECT COUNT(*) FROM training_puzzle_classification")) {
            assertThat(BackupFixture.count(file, query)).as(query).isEqualTo(BackupFixture.count(database, query));
        }
        // One self-contained file: no write-ahead log beside it.
        assertThat(file.resolveSibling(backup.name() + "-wal")).doesNotExist();
        assertThat(backups.list()).extracting(DatabaseBackups.Backup::name).containsExactly(backup.name());
    }

    @Test
    void theNewestThreeBackupsAreKeptButNeverOneWaitingToBeRestored() throws Exception {
        Path database = BackupFixture.database(directory);
        DatabaseBackups backups = backups(database);
        List<String> made = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            made.add(backups.create().name());
        }

        assertThat(backups.list()).extracting(DatabaseBackups.Backup::name)
                .containsExactly(made.get(3), made.get(2), made.get(1));

        assertThat(backups.requestRestore(made.get(1))).isTrue();
        backups.create();
        assertThat(backups.list()).extracting(DatabaseBackups.Backup::name).contains(made.get(1)).hasSize(4);
        assertThat(backups.pendingRestore()).contains(made.get(1));

        backups.cancelRestore();
        assertThat(backups.pendingRestore()).isEmpty();
    }

    @Test
    void onlyAnExistingBackupCanBeRestored() throws Exception {
        Path database = BackupFixture.database(directory);
        DatabaseBackups backups = backups(database);
        String name = backups.create().name();
        Files.writeString(directory.resolve("backups/notes.db"), "x");

        for (String other : new String[] {
                null, "", "../chess-tweek.db", "notes.db", directory.resolve("chess-tweek.db").toString(),
                "chess-tweek-20990101T000000000Z.db", name + "/.."}) {
            assertThat(backups.requestRestore(other)).as(String.valueOf(other)).isFalse();
        }
        assertThat(backups.pendingRestore()).isEmpty();
        assertThat(backups.requestRestore(name)).isTrue();
    }

    @Test
    void aBackupNeedsFreeSpaceAndLeavesNothingWhenRefused() throws Exception {
        Path database = MigratedDatabase.at(directory.resolve("chess-tweek.db"));
        DatabaseBackups backups = new DatabaseBackups(database, directory.resolve("backups"), clock, Long.MAX_VALUE);

        assertThatThrownBy(backups::create)
                .isInstanceOfSatisfying(DatabaseBackups.BackupException.class, exception ->
                        assertThat(exception.failure()).isEqualTo(DatabaseBackups.CreateFailure.INSUFFICIENT_DISK));
        assertThat(backups.list()).isEmpty();
    }

    @Test
    void aBackupRefusesABackupDirectoryOthersCanRead() throws Exception {
        Path database = MigratedDatabase.at(directory.resolve("chess-tweek.db"));
        Path shared = Files.createDirectory(directory.resolve("backups"));
        Files.setPosixFilePermissions(shared, PosixFilePermissions.fromString("rwxr-xr-x"));

        assertThatThrownBy(backups(database)::create)
                .isInstanceOfSatisfying(DatabaseBackups.BackupException.class, exception ->
                        assertThat(exception.failure()).isEqualTo(DatabaseBackups.CreateFailure.FAILED));
    }

    @Test
    void everyColumnNamedLikeAPuzzleReferenceIsClassified() throws Exception {
        Path database = MigratedDatabase.at(directory.resolve("chess-tweek.db"));
        Set<String> classified = new HashSet<>();
        for (BackupContents.Column column : BackupContents.PUZZLE_REFERENCES) {
            classified.add(column.table() + "." + column.name());
        }
        for (BackupContents.Column column : BackupContents.OTHER_PUZZLE_IDS) {
            classified.add(column.table() + "." + column.name());
        }
        classified.add(BackupContents.CURRENT + ".puzzle_id");
        classified.add(BackupContents.CATEGORY_MEMBER + ".puzzle_id");

        Set<String> found = new HashSet<>();
        try (var connection = BackupWriter.open(database, true);
                var statement = connection.createStatement();
                var result = statement.executeQuery("""
                        SELECT m.name, c.name FROM sqlite_master m JOIN pragma_table_info(m.name) c
                        WHERE m.type = 'table' AND c.name LIKE '%puzzle\\_id' ESCAPE '\\'
                        """)) {
            while (result.next()) {
                if (!BackupContents.EMPTY.contains(result.getString(1))) {
                    found.add(result.getString(1) + "." + result.getString(2));
                }
            }
        }

        assertThat(found).as("classify new Puzzle columns in BackupContents").isEqualTo(classified);
        for (String table : BackupContents.EMPTY) {
            assertThat(BackupFixture.count(database,
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '" + table + "'"))
                    .as(table).isOne();
        }
    }

    private DatabaseBackups backups(Path database) {
        return new DatabaseBackups(database, directory.resolve("backups"), clock, 0);
    }

    private static List<Long> ids(Path database, String query) throws Exception {
        List<Long> ids = new ArrayList<>();
        try (var connection = BackupWriter.open(database, true);
                var statement = connection.createStatement();
                var result = statement.executeQuery(query)) {
            while (result.next()) {
                ids.add(result.getLong(1));
            }
        }
        return ids;
    }

    /** A clock a second further on at every reading, so each backup gets its own name. */
    static final class MovingClock extends Clock {

        private Instant now = Instant.parse("2026-12-22T10:00:00Z");

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public synchronized Instant instant() {
            now = now.plus(Duration.ofSeconds(1));
            return now;
        }
    }
}
