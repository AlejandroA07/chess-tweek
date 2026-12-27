package com.chesstweek.shared.database;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Clock;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.transaction.PlatformTransactionManager;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(DatabaseProperties.class)
class DatabaseConfiguration {

    /**
     * How long a write waits for SQLite's single writer before failing: longer than an index
     * rebuild (a few seconds), so a click during one waits instead of failing
     * (docs/specs/platform-upgrade.md, Phase 4, Startup).
     */
    static final int BUSY_TIMEOUT_MS = 15_000;
    private static final Logger LOGGER = LoggerFactory.getLogger(DatabaseConfiguration.class);
    private static final String MIGRATIONS = "classpath:db/migration/V*__*.sql";
    private static final Pattern MIGRATION_VERSION = Pattern.compile("V(\\d+)__.*\\.sql");
    private static final Set<PosixFilePermission> DIRECTORY_PERMISSIONS =
            PosixFilePermissions.fromString("rwx------");
    private static final Set<PosixFilePermission> FILE_PERMISSIONS =
            PosixFilePermissions.fromString("rw-------");

    /**
     * Applies a restore the owner asked for, before anything opens the database
     * (docs/specs/backup-restore.md). A restore that cannot even start is logged and skipped: the
     * app opens on its current database.
     */
    @Bean
    RestoreAtStart restoreAtStart(DatabaseProperties properties) throws IOException {
        var databasePath = prepareDatabasePath(properties.path());
        try {
            return new RestoreAtStart(StartupRestore.apply(
                    databasePath, new BackupFolder(properties.backups()), newestMigration(), Clock.systemUTC()));
        } catch (IOException exception) {
            LOGGER.warn("Could not apply a requested restore: {}", exception.getClass().getSimpleName());
            return new RestoreAtStart(false);
        }
    }

    @Bean(destroyMethod = "close")
    DataSource dataSource(DatabaseProperties properties, RestoreAtStart restore) throws IOException {
        // The restore has run (or had nothing to do) before the pool can open the file.
        Objects.requireNonNull(restore);
        var databasePath = prepareDatabasePath(properties.path());
        var sqlite = new SQLiteDataSource(sqliteConfig());
        sqlite.setUrl("jdbc:sqlite:" + databasePath);

        var pool = new HikariConfig();
        pool.setPoolName("chess-tweek-db");
        pool.setDataSource(sqlite);
        pool.setMaximumPoolSize(2);
        pool.setMinimumIdle(0);
        pool.setIdleTimeout(30_000);
        pool.setMaxLifetime(0);
        return new HikariDataSource(pool);
    }

    @Bean
    PlatformTransactionManager transactionManager(DataSource dataSource) {
        return new WriteFirstTransactionManager(dataSource);
    }

    /** The newest migration this version of the app holds: a backup from a newer one is refused. */
    static int newestMigration() throws IOException {
        int newest = 0;
        for (Resource migration : new PathMatchingResourcePatternResolver().getResources(MIGRATIONS)) {
            Matcher version = MIGRATION_VERSION.matcher(Objects.requireNonNullElse(migration.getFilename(), ""));
            if (version.matches()) {
                newest = Math.max(newest, Integer.parseInt(version.group(1)));
            }
        }
        return newest;
    }

    private Path prepareDatabasePath(Path configuredPath) throws IOException {
        var databasePath = configuredPath.toAbsolutePath().normalize();
        if (Files.isSymbolicLink(databasePath)) {
            throw new IOException("Database path must not be a symbolic link");
        }
        var parent = databasePath.getParent();
        if (parent != null) {
            var directoryAlreadyExists = Files.exists(parent);
            Files.createDirectories(parent);
            if (directoryAlreadyExists
                    && !Files.getPosixFilePermissions(parent).equals(DIRECTORY_PERMISSIONS)) {
                throw new IOException("Database directory must be owner-only");
            }
            if (!directoryAlreadyExists) {
                Files.setPosixFilePermissions(parent, DIRECTORY_PERMISSIONS);
            }
        }
        if (Files.notExists(databasePath)) {
            Files.createFile(databasePath, PosixFilePermissions.asFileAttribute(FILE_PERMISSIONS));
        }
        Files.setPosixFilePermissions(databasePath, FILE_PERMISSIONS);
        return databasePath;
    }

    private SQLiteConfig sqliteConfig() {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        config.setJournalMode(SQLiteConfig.JournalMode.WAL);
        config.setSynchronous(SQLiteConfig.SynchronousMode.NORMAL);
        config.setBusyTimeout(BUSY_TIMEOUT_MS);
        return config;
    }
}
