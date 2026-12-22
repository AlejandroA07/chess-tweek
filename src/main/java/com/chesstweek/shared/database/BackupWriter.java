package com.chesstweek.shared.database;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.sqlite.SQLiteConfig;

/**
 * Writes one backup file (docs/specs/backup-restore.md): the live database's schema, then its rows
 * as {@link BackupContents} selects them, read in one transaction so they are one moment of the
 * database while the app keeps working. Indexes and triggers are created after the rows, so the
 * copy fires no trigger. The file is checked for integrity and foreign keys before it is used.
 */
final class BackupWriter {

    private BackupWriter() {}

    static void write(Path live, Path target) throws IOException, SQLException {
        Files.deleteIfExists(target);
        Files.createFile(target, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
        List<SchemaItem> schema;
        Map<String, Set<String>> columns;
        try (Connection source = open(live, true)) {
            schema = schema(source);
            columns = columns(source, schema);
        }
        try (Connection backup = open(target, false); Statement statement = backup.createStatement()) {
            for (SchemaItem item : schema) {
                if (item.type().equals("table")) {
                    statement.execute(item.sql());
                }
            }
        }
        try (Connection source = open(live, false)) {
            try (PreparedStatement attach = source.prepareStatement("ATTACH DATABASE ? AS backup")) {
                attach.setString(1, target.toString());
                attach.execute();
            }
            source.setAutoCommit(false);
            try (Statement statement = source.createStatement()) {
                copyRows(statement, schema, columns);
                source.commit();
            } catch (SQLException exception) {
                source.rollback();
                throw exception;
            } finally {
                source.setAutoCommit(true);
            }
            try (Statement statement = source.createStatement()) {
                statement.execute("DETACH DATABASE backup");
            }
        }
        try (Connection backup = open(target, false); Statement statement = backup.createStatement()) {
            for (SchemaItem item : schema) {
                if (!item.type().equals("table")) {
                    statement.execute(item.sql());
                }
            }
        }
        check(target);
        try (FileChannel channel = FileChannel.open(target, StandardOpenOption.WRITE)) {
            channel.force(true);
        }
    }

    /** Fails unless the database passes SQLite's quick integrity check and has no broken reference. */
    static void check(Path database) throws SQLException {
        try (Connection connection = open(database, true); Statement statement = connection.createStatement()) {
            try (ResultSet result = statement.executeQuery("PRAGMA quick_check")) {
                if (!result.next() || !"ok".equals(result.getString(1))) {
                    throw new SQLException("Backup integrity check failed");
                }
            }
            try (ResultSet result = statement.executeQuery("PRAGMA foreign_key_check")) {
                if (result.next()) {
                    throw new SQLException("Backup has a broken reference in " + result.getString(1));
                }
            }
        }
    }

    /** A connection without foreign-key enforcement: rows are copied in table order and checked after. */
    static Connection open(Path database, boolean readOnly) throws SQLException {
        var config = new SQLiteConfig();
        config.setBusyTimeout(DatabaseConfiguration.BUSY_TIMEOUT_MS);
        config.setReadOnly(readOnly);
        return config.createConnection("jdbc:sqlite:" + database);
    }

    private static void copyRows(Statement statement, List<SchemaItem> schema, Map<String, Set<String>> columns)
            throws SQLException {
        List<String> tables = new ArrayList<>();
        for (SchemaItem item : schema) {
            if (item.type().equals("table") && !BackupContents.EMPTY.contains(item.name())) {
                tables.add(item.name());
            }
        }
        // The kept Puzzles first: the current observations and memberships follow them.
        if (tables.remove(BackupContents.PUZZLE)) {
            statement.execute("INSERT INTO backup." + quote(BackupContents.PUZZLE)
                    + " SELECT * FROM main." + quote(BackupContents.PUZZLE)
                    + " WHERE id IN (" + keptPuzzles(columns) + ")");
        }
        String kept = "SELECT id FROM backup." + quote(BackupContents.PUZZLE);
        for (String table : tables) {
            if (table.equals(BackupContents.CURRENT)) {
                List<String> names = new ArrayList<>(columns.get(table));
                List<String> values = names.stream()
                        .map(name -> name.equals(BackupContents.CURRENT_IMPORT) ? "NULL" : quote(name))
                        .toList();
                statement.execute("INSERT INTO backup." + quote(table)
                        + " (" + String.join(", ", names.stream().map(BackupWriter::quote).toList()) + ")"
                        + " SELECT " + String.join(", ", values) + " FROM main." + quote(table)
                        + " WHERE puzzle_id IN (" + kept + ")");
            } else if (table.equals(BackupContents.CATEGORY_MEMBER)) {
                statement.execute("INSERT INTO backup." + quote(table) + " SELECT * FROM main." + quote(table)
                        + " WHERE puzzle_id IN (" + kept + ")");
            } else {
                statement.execute("INSERT INTO backup." + quote(table) + " SELECT * FROM main." + quote(table));
            }
        }
        if (columns.containsKey("sqlite_sequence")) {
            // The copied rows started the backup's own counters; the live ones replace them.
            statement.execute("DELETE FROM backup.sqlite_sequence");
            statement.execute("INSERT INTO backup.sqlite_sequence SELECT * FROM main.sqlite_sequence");
        }
    }

    /** The Puzzle IDs the owner's rows name, and the built-in Puzzles, which no corpus import owns. */
    private static String keptPuzzles(Map<String, Set<String>> columns) {
        List<String> parts = new ArrayList<>();
        for (BackupContents.Column reference : BackupContents.PUZZLE_REFERENCES) {
            // A database from before a table existed (a safety backup ahead of the migrations) lacks it.
            if (columns.getOrDefault(reference.table(), Set.of()).contains(reference.name())) {
                parts.add("SELECT " + quote(reference.name()) + " FROM main." + quote(reference.table()));
            }
        }
        if (columns.getOrDefault(BackupContents.CURRENT, Set.of()).contains(BackupContents.CURRENT_IMPORT)) {
            parts.add("SELECT puzzle_id FROM main." + quote(BackupContents.CURRENT)
                    + " WHERE " + BackupContents.CURRENT_IMPORT + " IS NULL");
        }
        return parts.isEmpty() ? "SELECT NULL WHERE 0" : String.join(" UNION ", parts);
    }

    /** Tables first, then indexes, triggers and views, as SQLite stored them. */
    private static List<SchemaItem> schema(Connection connection) throws SQLException {
        List<SchemaItem> items = new ArrayList<>();
        try (Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery("""
                        SELECT type, name, sql FROM sqlite_master
                        WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
                        ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END,
                                 rowid
                        """)) {
            while (result.next()) {
                items.add(new SchemaItem(result.getString(1), result.getString(2), result.getString(3)));
            }
        }
        return items;
    }

    /** Each table's columns in their stored order, including {@code sqlite_sequence} when present. */
    private static Map<String, Set<String>> columns(Connection connection, List<SchemaItem> schema)
            throws SQLException {
        Map<String, Set<String>> columns = new HashMap<>();
        List<String> tables = new ArrayList<>();
        for (SchemaItem item : schema) {
            if (item.type().equals("table")) {
                tables.add(item.name());
            }
        }
        try (Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery(
                        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")) {
            if (result.next()) {
                tables.add("sqlite_sequence");
            }
        }
        try (PreparedStatement statement = connection.prepareStatement("SELECT name FROM pragma_table_info(?)")) {
            for (String table : tables) {
                statement.setString(1, table);
                Set<String> names = new LinkedHashSet<>();
                try (ResultSet result = statement.executeQuery()) {
                    while (result.next()) {
                        names.add(result.getString(1));
                    }
                }
                columns.put(table, names);
            }
        }
        return columns;
    }

    static String quote(String identifier) {
        return '"' + identifier.replace("\"", "\"\"") + '"';
    }

    private record SchemaItem(String type, String name, String sql) {}
}
