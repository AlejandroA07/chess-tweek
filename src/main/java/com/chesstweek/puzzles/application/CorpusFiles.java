package com.chesstweek.puzzles.application;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The Puzzle corpus import's local files: the downloaded snapshot and its partial download in an
 * owner-only directory, their checksums, and the disk space an import needs. Moved from
 * {@link PuzzleCorpusService}.
 */
final class CorpusFiles {

    private static final Logger LOGGER = LoggerFactory.getLogger(CorpusFiles.class);

    private final Path directory;
    private final long requiredFreeBytes;
    private final long minimumFreeBytes;

    CorpusFiles(Path directory, long requiredFreeBytes, long minimumFreeBytes) {
        this.directory = directory.toAbsolutePath().normalize();
        this.requiredFreeBytes = requiredFreeBytes;
        this.minimumFreeBytes = minimumFreeBytes;
    }

    /** The free space an import keeps beyond what is left to download. */
    long requiredFreeBytes() {
        return requiredFreeBytes;
    }

    Path sourceFile(long importId) {
        return directory.resolve("lichess_db_puzzle-" + importId + ".csv.zst");
    }

    Path partFile(long importId) {
        return directory.resolve("lichess_db_puzzle-" + importId + ".csv.zst.part");
    }

    void prepareDirectory() throws ImportStop {
        try {
            if (Files.isSymbolicLink(directory)) {
                throw new ImportStop("storage_unavailable", false);
            }
            if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
                Files.createDirectories(directory);
                Files.setPosixFilePermissions(directory, PosixFilePermissions.fromString("rwx------"));
            }
        } catch (IOException | UnsupportedOperationException exception) {
            throw new ImportStop("storage_unavailable", false);
        }
    }

    /** Deletes an import's source and partial files; true when neither is left. */
    boolean deleteSource(long importId) {
        deleteQuietly(partFile(importId));
        deleteQuietly(sourceFile(importId));
        return existingBytes(partFile(importId)) == 0 && existingBytes(sourceFile(importId)) == 0;
    }

    /** Hands an import's files to a later import of the same snapshot, which then need not download it. */
    void adopt(long fromImportId, long toImportId) {
        move(partFile(fromImportId), partFile(toImportId));
        move(sourceFile(fromImportId), sourceFile(toImportId));
    }

    private static void move(Path from, Path to) {
        try {
            if (Files.isRegularFile(from, LinkOption.NOFOLLOW_LINKS)) {
                Files.move(from, to, StandardCopyOption.ATOMIC_MOVE);
            }
        } catch (IOException exception) {
            LOGGER.warn("Puzzle corpus source file could not be reused; it is downloaded again");
        }
    }

    static void deleteQuietly(Path file) {
        try {
            if (!Files.isSymbolicLink(file)) {
                Files.deleteIfExists(file);
            }
        } catch (IOException exception) {
            LOGGER.warn("Puzzle corpus source file could not be deleted");
        }
    }

    static long existingBytes(Path file) {
        try {
            return Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) ? Files.size(file) : 0;
        } catch (IOException exception) {
            return 0;
        }
    }

    boolean enoughSpace(long remainingDownload) {
        return usableBytes() >= remainingDownload + requiredFreeBytes;
    }

    void requireMinimumSpace() throws ImportStop {
        if (usableBytes() < minimumFreeBytes) {
            throw new ImportStop("insufficient_disk", false);
        }
    }

    long usableBytes() {
        Path existing = directory;
        while (existing != null && !Files.exists(existing)) {
            existing = existing.getParent();
        }
        try {
            FileStore fileStore = Files.getFileStore(existing == null ? Path.of(".") : existing);
            return fileStore.getUsableSpace();
        } catch (IOException exception) {
            return 0;
        }
    }

    static String sha256(Path file) throws ImportStop {
        try (InputStream input = Files.newInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[1 << 20];
            int read;
            while ((read = input.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException | NoSuchAlgorithmException exception) {
            throw new ImportStop("storage_unavailable", false);
        }
    }
}
