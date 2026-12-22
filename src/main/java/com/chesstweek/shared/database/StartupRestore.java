package com.chesstweek.shared.database;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.chesstweek.shared.database.DatabaseBackups.RestoreFailure;

/**
 * Restores the backup the owner chose, at the start after the request, before anything opens the
 * database (docs/specs/backup-restore.md, "Restoring"). The backup is copied and checked, a safety
 * backup of the current database is made, and the checked copy replaces the database in one atomic
 * rename. Any failure leaves the current database as it was. The request is used once: a failed
 * restore is reported, not retried at every start.
 */
final class StartupRestore {

    private static final Logger LOGGER = LoggerFactory.getLogger(StartupRestore.class);

    private StartupRestore() {}

    /** Applies a requested restore; true when the database was replaced. */
    static boolean apply(Path database, BackupFolder folder, int schemaVersion, Clock clock) throws IOException {
        Optional<String> pending = folder.pending();
        folder.removePartials();
        if (pending.isEmpty()) {
            folder.clearPending();
            return false;
        }
        folder.clearPending();
        String name = pending.get();
        Path work = database.resolveSibling(database.getFileName() + ".restoring");
        String safety = null;
        try {
            Path chosen = folder.find(name).orElseThrow(() -> new Failed(RestoreFailure.BACKUP_MISSING));
            copyAndCheck(chosen, work, schemaVersion);
            safety = folder.newName(Instant.now(clock).truncatedTo(ChronoUnit.MILLIS), true);
            makeSafetyBackup(database, folder, safety);
            replace(database, work);
        } catch (Failed failed) {
            Files.deleteIfExists(work);
            report(folder, new BackupFolder.Report(name, safety, Instant.now(clock), failed.failure));
            LOGGER.warn("Restore of {} failed ({}); the database is unchanged", name, failed.failure);
            return false;
        }
        LOGGER.info("Restored backup {}; the database before it is in {}", name, safety);
        report(folder, new BackupFolder.Report(name, safety, Instant.now(clock), null));
        try {
            folder.prune(name);
        } catch (IOException exception) {
            LOGGER.warn("Could not remove old backups: {}", exception.getClass().getSimpleName());
        }
        return true;
    }

    /** A report that cannot be written is logged; it never stops the start. */
    private static void report(BackupFolder folder, BackupFolder.Report report) {
        try {
            folder.writeReport(report);
        } catch (IOException exception) {
            LOGGER.warn("Could not record the restore: {}", exception.getClass().getSimpleName());
        }
    }

    private static void copyAndCheck(Path chosen, Path work, int schemaVersion) throws IOException, Failed {
        try {
            Files.deleteIfExists(work);
            Files.createFile(work, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
            Files.copy(chosen, work, StandardCopyOption.REPLACE_EXISTING, LinkOption.NOFOLLOW_LINKS);
            BackupWriter.check(work);
            int version = schemaVersion(work);
            if (version > schemaVersion) {
                throw new Failed(RestoreFailure.BACKUP_NEWER);
            }
        } catch (IOException | SQLException exception) {
            LOGGER.warn("Backup check failed: {}", exception.getClass().getSimpleName());
            throw new Failed(RestoreFailure.BACKUP_DAMAGED);
        }
    }

    /** The newest migration in the backup; a backup with a failed or no migration history is damaged. */
    private static int schemaVersion(Path backup) throws SQLException, Failed {
        try (Connection connection = BackupWriter.open(backup, true);
                Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery("""
                        SELECT COUNT(*), SUM(success = 0), MAX(CAST(version AS INTEGER))
                        FROM flyway_schema_history WHERE version IS NOT NULL
                        """)) {
            if (!result.next() || result.getInt(1) == 0 || result.getInt(2) != 0) {
                throw new Failed(RestoreFailure.BACKUP_DAMAGED);
            }
            return result.getInt(3);
        }
    }

    private static void makeSafetyBackup(Path database, BackupFolder folder, String safety) throws Failed {
        try {
            folder.prepare();
            BackupWriter.write(database, folder.partial(safety));
            folder.complete(safety);
        } catch (IOException | SQLException exception) {
            LOGGER.warn("Safety backup failed: {}", exception.getClass().getSimpleName());
            try {
                Files.deleteIfExists(folder.partial(safety));
            } catch (IOException ignored) {
                LOGGER.warn("Could not remove a partial safety backup");
            }
            throw new Failed(RestoreFailure.SAFETY_BACKUP_FAILED);
        }
    }

    /**
     * Moves the write-ahead log into the database file, then renames the checked copy over it. The
     * rename is atomic, so the database is either the old one or the restored one.
     */
    private static void replace(Path database, Path work) throws Failed {
        try {
            if (Files.exists(database)) {
                try (Connection connection = BackupWriter.open(database, false);
                        Statement statement = connection.createStatement();
                        ResultSet result = statement.executeQuery("PRAGMA wal_checkpoint(TRUNCATE)")) {
                    if (result.next() && result.getInt(1) != 0) {
                        throw new Failed(RestoreFailure.REPLACE_FAILED);
                    }
                }
            }
            try (FileChannel channel = FileChannel.open(work, StandardOpenOption.WRITE)) {
                channel.force(true);
            }
            Files.move(work, database, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException | SQLException exception) {
            LOGGER.warn("Database replacement failed: {}", exception.getClass().getSimpleName());
            throw new Failed(RestoreFailure.REPLACE_FAILED);
        }
        try {
            // The old database's empty log and shared-memory index must not be read as the new one's.
            Files.deleteIfExists(database.resolveSibling(database.getFileName() + "-wal"));
            Files.deleteIfExists(database.resolveSibling(database.getFileName() + "-shm"));
        } catch (IOException exception) {
            LOGGER.warn("Could not remove the old database's log files: {}", exception.getClass().getSimpleName());
        }
    }

    private static final class Failed extends Exception {

        private static final long serialVersionUID = 1L;

        private final RestoreFailure failure;

        Failed(RestoreFailure failure) {
            super(failure.name(), null, false, false);
            this.failure = failure;
        }
    }
}
