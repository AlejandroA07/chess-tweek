package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Clock;

/** Real backups of a small test database, for tests outside this package such as the controller's. */
public final class TestBackups {

    private TestBackups() {}

    /** A database with owner data and corpus Puzzles in {@code directory}, and its backups beside it. */
    public static DatabaseBackups in(Path directory) throws SQLException {
        Path database = BackupFixture.database(directory);
        return new DatabaseBackups(database, directory.resolve("backups"), Clock.systemUTC(), 0);
    }
}
