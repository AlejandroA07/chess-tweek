package com.chesstweek.shared.database;

import java.io.IOException;
import java.io.Reader;
import java.io.StringWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;

/**
 * The owner-only backup directory (docs/specs/backup-restore.md): backup files named with their UTC
 * time, the marker of a restore waiting for the next start, and the report of the last restore.
 * Only names this class made are ever read, so a request cannot name another file.
 */
final class BackupFolder {

    /** How many backups are kept, safety backups included (owner decision, 2026-12-22). */
    static final int KEPT = 3;

    private static final Pattern NAME =
            Pattern.compile("chess-tweek-(\\d{8}T\\d{9}Z)(-before-restore)?\\.db");
    private static final DateTimeFormatter STAMP =
            DateTimeFormatter.ofPattern("uuuuMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC);
    private static final String PARTIAL = ".partial";
    private static final String PENDING = "restore-pending";
    private static final String REPORT = "last-restore.properties";
    private static final Set<PosixFilePermission> DIRECTORY = PosixFilePermissions.fromString("rwx------");
    private static final Set<PosixFilePermission> FILE = PosixFilePermissions.fromString("rw-------");

    private final Path directory;

    BackupFolder(Path directory) {
        this.directory = directory.toAbsolutePath().normalize();
    }

    Path directory() {
        return directory;
    }

    /** Creates the directory owner-only, or requires an existing one to be owner-only and real. */
    void prepare() throws IOException {
        if (Files.isSymbolicLink(directory)) {
            throw new IOException("Backup directory must not be a symbolic link");
        }
        if (Files.notExists(directory)) {
            Files.createDirectories(directory);
            Files.setPosixFilePermissions(directory, DIRECTORY);
        } else if (!Files.getPosixFilePermissions(directory).equals(DIRECTORY)) {
            throw new IOException("Backup directory must be owner-only");
        }
    }

    static boolean validName(@Nullable String name) {
        return name != null && NAME.matcher(name).matches();
    }

    String newName(Instant at, boolean beforeRestore) {
        return "chess-tweek-" + STAMP.format(at) + (beforeRestore ? "-before-restore" : "") + ".db";
    }

    Path partial(String name) {
        return directory.resolve(name + PARTIAL);
    }

    /** Gives a finished partial file its name; the rename is atomic, so a backup is whole or absent. */
    Path complete(String name) throws IOException {
        Path file = directory.resolve(name);
        Files.move(partial(name), file, StandardCopyOption.ATOMIC_MOVE);
        return file;
    }

    /** The backup file with this name, when the name is a backup's and the file is a real one. */
    Optional<Path> find(@Nullable String name) {
        if (!validName(name)) {
            return Optional.empty();
        }
        Path file = directory.resolve(name);
        return Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) ? Optional.of(file) : Optional.empty();
    }

    /** Every backup, newest first. */
    List<Entry> list() throws IOException {
        List<Entry> entries = new ArrayList<>();
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
            return entries;
        }
        try (DirectoryStream<Path> files = Files.newDirectoryStream(directory)) {
            for (Path file : files) {
                Matcher match = NAME.matcher(file.getFileName().toString());
                if (match.matches() && Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                    entries.add(new Entry(
                            file.getFileName().toString(),
                            Instant.from(STAMP.parse(match.group(1))),
                            Files.size(file),
                            match.group(2) != null));
                }
            }
        }
        entries.sort(Comparator.comparing(Entry::createdAt).reversed());
        return entries;
    }

    /** Removes all but the newest {@link #KEPT} backups, never the one named {@code keep}. */
    void prune(@Nullable String keep) throws IOException {
        List<Entry> entries = list();
        for (Entry entry : entries.subList(Math.min(KEPT, entries.size()), entries.size())) {
            if (!entry.name().equals(keep)) {
                Files.deleteIfExists(directory.resolve(entry.name()));
            }
        }
    }

    /** Deletes what an interrupted backup left behind. */
    void removePartials() throws IOException {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
            return;
        }
        try (DirectoryStream<Path> files = Files.newDirectoryStream(directory, "*" + PARTIAL)) {
            for (Path file : files) {
                Files.deleteIfExists(file);
            }
        }
    }

    Optional<String> pending() throws IOException {
        Path file = directory.resolve(PENDING);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
            return Optional.empty();
        }
        String name = Files.readString(file, StandardCharsets.UTF_8).strip();
        return validName(name) ? Optional.of(name) : Optional.empty();
    }

    void setPending(String name) throws IOException {
        if (!validName(name)) {
            throw new IllegalArgumentException("Not a backup name");
        }
        writeAtomically(PENDING, name);
    }

    void clearPending() throws IOException {
        Files.deleteIfExists(directory.resolve(PENDING));
    }

    Optional<Report> report() throws IOException {
        Path file = directory.resolve(REPORT);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
            return Optional.empty();
        }
        var properties = new Properties();
        try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        try {
            String backup = properties.getProperty("backup");
            String safety = properties.getProperty("safetyBackup");
            String failure = properties.getProperty("failure");
            if (!validName(backup) || (safety != null && !validName(safety))) {
                return Optional.empty();
            }
            return Optional.of(new Report(
                    backup,
                    safety,
                    Instant.parse(properties.getProperty("at", "")),
                    failure == null ? null : DatabaseBackups.RestoreFailure.valueOf(failure)));
        } catch (RuntimeException unreadable) {
            // A report this version cannot read says nothing; the next restore replaces it.
            return Optional.empty();
        }
    }

    void writeReport(Report report) throws IOException {
        var properties = new Properties();
        properties.setProperty("backup", report.backup());
        if (report.safetyBackup() != null) {
            properties.setProperty("safetyBackup", report.safetyBackup());
        }
        properties.setProperty("at", report.at().toString());
        if (report.failure() != null) {
            properties.setProperty("failure", report.failure().name());
        }
        var text = new StringWriter();
        properties.store(text, null);
        writeAtomically(REPORT, text.toString());
    }

    private void writeAtomically(String name, String content) throws IOException {
        prepare();
        Path temporary = directory.resolve(name + PARTIAL);
        Files.deleteIfExists(temporary);
        Files.createFile(temporary, PosixFilePermissions.asFileAttribute(FILE));
        try (Writer writer = Files.newBufferedWriter(temporary, StandardCharsets.UTF_8)) {
            writer.write(content);
        }
        Files.move(temporary, directory.resolve(name), StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING);
    }

    record Entry(String name, Instant createdAt, long bytes, boolean beforeRestore) {}

    /** The last restore: {@code failure} is null when it replaced the database. */
    record Report(
            String backup,
            @Nullable String safetyBackup,
            Instant at,
            DatabaseBackups.@Nullable RestoreFailure failure) {}
}
