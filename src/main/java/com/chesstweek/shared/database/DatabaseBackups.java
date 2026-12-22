package com.chesstweek.shared.database;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantLock;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * The owner's backups (docs/specs/backup-restore.md): making one on request, listing them, and
 * asking for one to be restored at the next start, which {@link StartupRestore} does before
 * anything opens the database. Every failure that reaches a caller is reported without a path.
 */
@Component
public final class DatabaseBackups {

    private static final Logger LOGGER = LoggerFactory.getLogger(DatabaseBackups.class);
    /** The free space a backup requires; the owner's data is far smaller (about 20 MB). */
    static final long MINIMUM_FREE_BYTES = 512L * 1024 * 1024;

    private final Path database;
    private final BackupFolder folder;
    private final Clock clock;
    private final long minimumFreeBytes;
    private final ReentrantLock running = new ReentrantLock();

    @Autowired
    DatabaseBackups(DatabaseProperties properties) {
        this(properties.path(), properties.backups(), Clock.systemUTC(), MINIMUM_FREE_BYTES);
    }

    DatabaseBackups(Path database, Path backups, Clock clock, long minimumFreeBytes) {
        this.database = database.toAbsolutePath().normalize();
        this.folder = new BackupFolder(backups);
        this.clock = clock;
        this.minimumFreeBytes = minimumFreeBytes;
    }

    /** How many backups are kept. */
    public int kept() {
        return BackupFolder.KEPT;
    }

    /** Every backup, newest first. */
    public List<Backup> list() {
        try {
            return folder.list().stream()
                    .map(entry -> new Backup(entry.name(), entry.createdAt(), entry.bytes(), entry.beforeRestore()))
                    .toList();
        } catch (IOException exception) {
            throw new UncheckedIOException("Backups could not be listed", exception);
        }
    }

    /** Makes a backup now, then keeps only the newest ones; one backup runs at a time. */
    public Backup create() throws BackupException {
        if (!running.tryLock()) {
            throw new BackupException(CreateFailure.BUSY);
        }
        String name = null;
        try {
            folder.prepare();
            folder.removePartials();
            if (Files.getFileStore(folder.directory()).getUsableSpace() < minimumFreeBytes) {
                throw new BackupException(CreateFailure.INSUFFICIENT_DISK);
            }
            Instant at = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS);
            name = folder.newName(at, false);
            BackupWriter.write(database, folder.partial(name));
            Path file = folder.complete(name);
            folder.prune(folder.pending().orElse(null));
            return new Backup(name, at, Files.size(file), false);
        } catch (IOException | SQLException exception) {
            LOGGER.warn("Backup failed: {}", exception.getClass().getSimpleName());
            if (name != null) {
                try {
                    Files.deleteIfExists(folder.partial(name));
                } catch (IOException ignored) {
                    LOGGER.warn("Could not remove a partial backup");
                }
            }
            throw new BackupException(CreateFailure.FAILED);
        } finally {
            running.unlock();
        }
    }

    /** Asks for this backup to replace the database at the next start; false when there is no such backup. */
    public boolean requestRestore(@Nullable String name) {
        if (folder.find(name).isEmpty()) {
            return false;
        }
        try {
            folder.setPending(name);
            return true;
        } catch (IOException exception) {
            throw new UncheckedIOException("The restore could not be requested", exception);
        }
    }

    public void cancelRestore() {
        try {
            folder.clearPending();
        } catch (IOException exception) {
            throw new UncheckedIOException("The restore could not be cancelled", exception);
        }
    }

    /** The backup waiting to be restored at the next start. */
    public Optional<String> pendingRestore() {
        try {
            return folder.pending().filter(name -> folder.find(name).isPresent());
        } catch (IOException exception) {
            throw new UncheckedIOException("The pending restore could not be read", exception);
        }
    }

    /** The outcome of the last restore. */
    public Optional<RestoreReport> lastRestore() {
        try {
            return folder.report().map(report -> new RestoreReport(
                    report.failure() == null, report.backup(), report.safetyBackup(), report.at(), report.failure()));
        } catch (IOException exception) {
            throw new UncheckedIOException("The last restore could not be read", exception);
        }
    }

    public record Backup(String name, Instant createdAt, long bytes, boolean beforeRestore) {}

    /** {@code failure} is null when the restore replaced the database. */
    public record RestoreReport(
            boolean restored,
            String backup,
            @Nullable String safetyBackup,
            Instant at,
            @Nullable RestoreFailure failure) {}

    /** Why a restore left the database as it was. */
    public enum RestoreFailure {
        /** The chosen backup was gone. */
        BACKUP_MISSING,
        /** The backup failed its integrity, reference, or schema-history check. */
        BACKUP_DAMAGED,
        /** The backup was made by a newer Chess Tweek. */
        BACKUP_NEWER,
        /** The safety backup of the current database could not be made. */
        SAFETY_BACKUP_FAILED,
        /** The database file could not be replaced. */
        REPLACE_FAILED
    }

    public enum CreateFailure {
        /** Another backup is running. */
        BUSY,
        INSUFFICIENT_DISK,
        FAILED
    }

    public static final class BackupException extends Exception {

        private static final long serialVersionUID = 1L;

        private final CreateFailure failure;

        BackupException(CreateFailure failure) {
            super(failure.name());
            this.failure = failure;
        }

        public CreateFailure failure() {
            return failure;
        }
    }
}
