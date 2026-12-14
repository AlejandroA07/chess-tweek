package com.chesstweek;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.SQLException;
import java.util.Set;

import org.flywaydb.core.Flyway;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

/**
 * A test database that already holds every migration, so an application started on it skips
 * them (docs/dev/2026-12-14-faster-backend-tests.md). Flyway migrates one template per test JVM
 * with the application's SQLite settings; each test gets its own copy. Startup work beyond the
 * migrations still runs as on a first start, since the template holds only the migrations.
 * {@code MigratedDatabaseTest} proves a copy matches a database the application migrated itself.
 */
public final class MigratedDatabase {

    private static final Set<PosixFilePermission> DIRECTORY_PERMISSIONS =
            PosixFilePermissions.fromString("rwx------");
    private static final Set<PosixFilePermission> FILE_PERMISSIONS =
            PosixFilePermissions.fromString("rw-------");

    private static Path template;

    private MigratedDatabase() {}

    /**
     * Places a migrated database at {@code databasePath} unless one is already there, so a
     * restarted application keeps its data, and returns the path. A missing directory is created
     * owner-only, as the application creates it.
     */
    public static synchronized Path at(Path databasePath) {
        try {
            if (Files.exists(databasePath)) {
                return databasePath;
            }
            Path parent = databasePath.toAbsolutePath().normalize().getParent();
            if (Files.notExists(parent)) {
                Files.createDirectories(parent);
                Files.setPosixFilePermissions(parent, DIRECTORY_PERMISSIONS);
            }
            Files.copy(template(), databasePath);
            Files.setPosixFilePermissions(databasePath, FILE_PERMISSIONS);
            return databasePath;
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    private static Path template() throws IOException {
        if (template == null) {
            Path directory = Files.createTempDirectory("chess-tweek-template");
            Path file = directory.resolve("chess-tweek.db");
            directory.toFile().deleteOnExit();
            file.toFile().deleteOnExit();

            // The settings DatabaseConfiguration gives the application's connections.
            var config = new SQLiteConfig();
            config.enforceForeignKeys(true);
            config.setJournalMode(SQLiteConfig.JournalMode.WAL);
            config.setSynchronous(SQLiteConfig.SynchronousMode.NORMAL);
            var dataSource = new SQLiteDataSource(config);
            dataSource.setUrl("jdbc:sqlite:" + file);
            Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();
            // Move everything from the write-ahead log into the file, so the file alone is complete.
            try (var connection = dataSource.getConnection(); var statement = connection.createStatement()) {
                statement.execute("PRAGMA wal_checkpoint(TRUNCATE)");
            } catch (SQLException exception) {
                throw new IOException("Could not complete the template database", exception);
            }
            template = file;
        }
        return template;
    }
}
