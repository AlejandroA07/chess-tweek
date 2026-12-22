package com.chesstweek.shared.database;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.shared.database.DatabaseBackups.RestoreFailure;

import static org.assertj.core.api.Assertions.assertThat;

class StartupRestoreTest {

    private static final String PROFILE_NAME = "SELECT COUNT(*) FROM accounts_profile WHERE display_name = 'Owner'";
    private static final String RENAMED = "SELECT COUNT(*) FROM accounts_profile WHERE display_name = 'Renamed'";

    @TempDir
    Path directory;

    private final DatabaseBackupsTest.MovingClock clock = new DatabaseBackupsTest.MovingClock();
    private Path database;
    private DatabaseBackups backups;
    private BackupFolder folder;
    private String backup;

    @BeforeEach
    void backUpThenChangeTheDatabase() throws Exception {
        database = BackupFixture.database(directory);
        backups = new DatabaseBackups(database, directory.resolve("backups"), clock, 0);
        folder = new BackupFolder(directory.resolve("backups"));
        backup = backups.create().name();
        BackupFixture.execute(database, "UPDATE accounts_profile SET display_name = 'Renamed'");
    }

    @Test
    void nothingHappensWithoutARequest() throws Exception {
        assertThat(apply()).isFalse();
        assertThat(BackupFixture.count(database, RENAMED)).isOne();
        assertThat(backups.lastRestore()).isEmpty();
    }

    @Test
    void aRequestedBackupReplacesTheDatabaseAfterASafetyBackup() throws Exception {
        backups.requestRestore(backup);

        assertThat(apply()).isTrue();

        assertThat(BackupFixture.count(database, PROFILE_NAME)).isOne();
        assertThat(BackupFixture.count(database, "SELECT COUNT(*) FROM training_puzzle")).isEqualTo(2);
        assertThat(Files.getPosixFilePermissions(database)).isEqualTo(PosixFilePermissions.fromString("rw-------"));
        assertThat(database.resolveSibling("chess-tweek.db.restoring")).doesNotExist();
        assertThat(backups.pendingRestore()).isEmpty();
        DatabaseBackups.RestoreReport report = backups.lastRestore().orElseThrow();
        assertThat(report.restored()).isTrue();
        assertThat(report.backup()).isEqualTo(backup);
        assertThat(report.failure()).isNull();
        // The safety backup holds the database as it was just before.
        Path safety = directory.resolve("backups").resolve(report.safetyBackup());
        assertThat(report.safetyBackup()).endsWith("-before-restore.db");
        assertThat(BackupFixture.count(safety, RENAMED)).isOne();
        assertThat(backups.list()).extracting(DatabaseBackups.Backup::beforeRestore).containsExactly(true, false);
        // The request is used once.
        assertThat(apply()).isFalse();
    }

    @Test
    void aDamagedBackupLeavesTheDatabaseAsItWas() throws Exception {
        Files.writeString(directory.resolve("backups").resolve(backup), "not a database");
        backups.requestRestore(backup);

        assertFailed(RestoreFailure.BACKUP_DAMAGED);
        // Nothing was replaced, so no safety backup was needed.
        assertThat(backups.lastRestore().orElseThrow().safetyBackup()).isNull();
    }

    @Test
    void aBackupWithABrokenReferenceIsDamaged() throws Exception {
        Path file = directory.resolve("backups").resolve(backup);
        BackupFixture.execute(file, "DELETE FROM training_puzzle WHERE id = " + BackupFixture.ATTEMPTED);
        backups.requestRestore(backup);

        assertFailed(RestoreFailure.BACKUP_DAMAGED);
    }

    @Test
    void aBackupFromANewerAppIsRefused() throws Exception {
        BackupFixture.execute(directory.resolve("backups").resolve(backup), """
                INSERT INTO flyway_schema_history (
                    installed_rank, version, description, type, script, installed_by, execution_time, success
                ) VALUES (999, '999', 'future', 'SQL', 'V999__future.sql', 'test', 0, 1)
                """);
        backups.requestRestore(backup);

        assertFailed(RestoreFailure.BACKUP_NEWER);
    }

    @Test
    void aMissingBackupLeavesTheDatabaseAsItWas() throws Exception {
        backups.requestRestore(backup);
        Files.delete(directory.resolve("backups").resolve(backup));

        assertFailed(RestoreFailure.BACKUP_MISSING);
    }

    @Test
    void noRestoreWithoutASafetyBackup() throws Exception {
        backups.requestRestore(backup);
        // Others may read the directory now, so no safety backup (and no report) is written there.
        Files.setPosixFilePermissions(directory.resolve("backups"), PosixFilePermissions.fromString("rwxr-x---"));

        assertThat(apply()).isFalse();
        assertThat(BackupFixture.count(database, RENAMED)).isOne();
        assertThat(database.resolveSibling("chess-tweek.db.restoring")).doesNotExist();
        Files.setPosixFilePermissions(directory.resolve("backups"), PosixFilePermissions.fromString("rwx------"));
        assertThat(backups.pendingRestore()).isEmpty();
        assertThat(backups.list()).extracting(DatabaseBackups.Backup::name).containsExactly(backup);
    }

    private void assertFailed(RestoreFailure failure) throws Exception {
        assertThat(apply()).isFalse();
        assertThat(BackupFixture.count(database, RENAMED)).isOne();
        assertThat(database.resolveSibling("chess-tweek.db.restoring")).doesNotExist();
        assertThat(backups.pendingRestore()).isEmpty();
        DatabaseBackups.RestoreReport report = backups.lastRestore().orElseThrow();
        assertThat(report.restored()).isFalse();
        assertThat(report.failure()).isEqualTo(failure);
    }

    private boolean apply() throws Exception {
        return StartupRestore.apply(database, folder, DatabaseConfiguration.newestMigration(), clock);
    }
}
