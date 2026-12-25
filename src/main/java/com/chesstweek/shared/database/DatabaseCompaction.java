package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.sqlite.SQLiteErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Check and compact (docs/specs/puzzle-library-filter.md, Storage): SQLite's integrity check, then
 * {@code VACUUM}, which rewrites the database without the space deleted rows left behind. A
 * database that fails the check is never rewritten. {@code VACUUM} is one transaction, so stopping
 * it part way leaves the database as it was. Other writes wait while it runs, so callers run it
 * inside a {@link MaintenanceLock} turn and never during an import.
 */
@Component
public final class DatabaseCompaction {

    private static final Logger LOGGER = LoggerFactory.getLogger(DatabaseCompaction.class);

    private final Path database;
    private volatile Statement running;
    private volatile boolean stopped;

    @Autowired
    DatabaseCompaction(DatabaseProperties properties) {
        this(properties.path());
    }

    DatabaseCompaction(Path database) {
        this.database = database.toAbsolutePath().normalize();
    }

    /**
     * The free space compacting needs for this much live data: SQLite builds the new copy in a
     * temporary file, then writes it through the write-ahead log, so twice the data's size.
     */
    public static long requiredFreeBytes(long liveBytes) {
        return Math.multiplyExact(liveBytes, 2);
    }

    /** Checks the database, then compacts it; {@code beforeCompacting} runs between the two. */
    public Outcome run(Runnable beforeCompacting) {
        try (Connection connection = BackupWriter.open(database, false);
                Statement statement = connection.createStatement()) {
            running = statement;
            if (!sound(statement)) {
                LOGGER.warn("The database failed its integrity check and was not compacted");
                return Outcome.DAMAGED;
            }
            if (stopped) {
                return Outcome.FAILED;
            }
            beforeCompacting.run();
            statement.execute("VACUUM");
            // Shrinks the file now. A reader can hold this back; SQLite then does it later.
            statement.execute("PRAGMA wal_checkpoint(TRUNCATE)");
            return Outcome.COMPACTED;
        } catch (SQLException exception) {
            LOGGER.warn("Compacting the database failed: SQLite code {}", exception.getErrorCode());
            // Damage can also stop the check itself instead of being reported by it.
            return exception.getErrorCode() == SQLiteErrorCode.SQLITE_CORRUPT.code
                    ? Outcome.DAMAGED : Outcome.FAILED;
        } finally {
            running = null;
        }
    }

    /** Stops a running check or compaction when the application shuts down. */
    public void stop() {
        stopped = true;
        Statement statement = running;
        if (statement != null) {
            try {
                statement.cancel();
            } catch (SQLException exception) {
                LOGGER.info("Compacting had already ended");
            }
        }
    }

    private static boolean sound(Statement statement) throws SQLException {
        try (ResultSet result = statement.executeQuery("PRAGMA integrity_check(1)")) {
            return result.next() && "ok".equals(result.getString(1));
        }
    }

    public enum Outcome {
        COMPACTED,
        /** The integrity check found a problem; nothing was rewritten. */
        DAMAGED,
        FAILED
    }
}
