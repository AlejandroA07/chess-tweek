package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.util.Objects;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where the database and its backups live. Backups default to a {@code backups} directory beside
 * the database (docs/specs/backup-restore.md).
 */
@ConfigurationProperties("chess-tweek.database")
record DatabaseProperties(Path path, @Nullable Path backups) {

    DatabaseProperties {
        Objects.requireNonNull(path, "Database path must be configured");
        if (backups == null) {
            Path parent = path.toAbsolutePath().normalize().getParent();
            backups = parent.resolve("backups");
        }
    }

    @Override
    public Path backups() {
        return Objects.requireNonNull(backups);
    }
}
