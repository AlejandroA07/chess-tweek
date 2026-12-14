package com.chesstweek;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.sqlite.SQLiteDataSource;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;

import static org.assertj.core.api.Assertions.assertThat;

/** A copied template is the database the application would have migrated for itself. */
class MigratedDatabaseTest {

    /** Columns that startup work fills with the current time, so two starts never agree on them. */
    private static final Set<String> STARTUP_CLOCK_COLUMNS =
            Set.of("training_openings_puzzle_index_state.built_at_ms");

    @TempDir
    Path directory;

    @Test
    void anApplicationStartedOnACopyEndsWithTheSameDatabaseAsAFreshStart() throws Exception {
        Path fresh = directory.resolve("fresh/chess-tweek.db");
        Path copied = MigratedDatabase.at(directory.resolve("copied/chess-tweek.db"));

        start(fresh);
        start(copied);

        assertThat(contents(copied)).isEqualTo(contents(fresh)).isNotEmpty();
    }

    @Test
    void aCopyIsOwnerOnlyAndAnExistingDatabaseIsKept() throws Exception {
        Path database = MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db"));
        // The application refuses a database directory that is not owner-only.
        start(database);

        assertThat(Files.getPosixFilePermissions(database.getParent()))
                .isEqualTo(PosixFilePermissions.fromString("rwx------"));
        assertThat(Files.getPosixFilePermissions(database))
                .isEqualTo(PosixFilePermissions.fromString("rw-------"));
        try (Connection connection = open(database); var statement = connection.createStatement()) {
            statement.execute("CREATE TABLE test_marker (id INTEGER)");
        }
        assertThat(MigratedDatabase.at(database)).isEqualTo(database);
        assertThat(tables(database)).contains("test_marker");
    }

    private static void start(Path database) {
        new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + database, "--logging.level.root=OFF")
                .close();
    }

    /** Every schema entry, the applied migrations, and every row of every other table. */
    private static List<String> contents(Path database) throws SQLException {
        var lines = new ArrayList<String>();
        try (Connection connection = open(database); var statement = connection.createStatement()) {
            try (var rows = statement.executeQuery(
                    "SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name")) {
                while (rows.next()) {
                    lines.add("schema " + rows.getString(1) + " " + rows.getString(2) + " "
                            + rows.getString(3) + " " + rows.getString(4));
                }
            }
            try (var rows = statement.executeQuery(
                    "SELECT version, description, checksum, success FROM flyway_schema_history"
                            + " ORDER BY installed_rank")) {
                while (rows.next()) {
                    lines.add("migration " + rows.getString(1) + " " + rows.getString(2) + " "
                            + rows.getString(3) + " " + rows.getString(4));
                }
            }
            for (String table : tables(database)) {
                if (table.equals("flyway_schema_history") || table.startsWith("sqlite_")) {
                    continue;
                }
                try (var rows = statement.executeQuery("SELECT * FROM \"" + table + "\"")) {
                    int columns = rows.getMetaData().getColumnCount();
                    var tableRows = new ArrayList<String>();
                    while (rows.next()) {
                        var row = new StringBuilder("row " + table);
                        for (int column = 1; column <= columns; column++) {
                            String name = table + "." + rows.getMetaData().getColumnName(column);
                            row.append(' ').append(
                                    STARTUP_CLOCK_COLUMNS.contains(name) ? "<time>" : rows.getString(column));
                        }
                        tableRows.add(row.toString());
                    }
                    tableRows.sort(null);
                    lines.addAll(tableRows);
                }
            }
        }
        return lines;
    }

    private static List<String> tables(Path database) throws SQLException {
        var names = new ArrayList<String>();
        try (Connection connection = open(database);
                var rows = connection.createStatement().executeQuery(
                        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")) {
            while (rows.next()) {
                names.add(rows.getString(1));
            }
        }
        return names;
    }

    private static Connection open(Path database) throws SQLException {
        var dataSource = new SQLiteDataSource();
        dataSource.setUrl("jdbc:sqlite:" + database);
        return dataSource.getConnection();
    }
}
