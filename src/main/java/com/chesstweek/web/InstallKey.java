package com.chesstweek.web;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * This copy's per-install secret (platform upgrade Part 2.2): 32 random bytes, created on first
 * start in an owner-only file and reused afterwards. The browser holds it in the install cookie,
 * received through the start link, and every API request must carry it.
 */
public final class InstallKey {

    private static final int KEY_BYTES = 32;
    private static final Pattern KEY_PATTERN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Set<PosixFilePermission> DIRECTORY_PERMISSIONS =
            PosixFilePermissions.fromString("rwx------");
    private static final Set<PosixFilePermission> FILE_PERMISSIONS =
            PosixFilePermissions.fromString("rw-------");

    private final byte[] value;

    private InstallKey(String value) {
        this.value = value.getBytes(StandardCharsets.US_ASCII);
    }

    /**
     * Reads the key at {@code path}, creating it first when absent. Fails when the file or its
     * folder is a symbolic link, is not owner-only, or does not hold a well-formed key.
     */
    public static InstallKey loadOrCreate(Path path, SecureRandom random) {
        Path keyPath = path.toAbsolutePath().normalize();
        try {
            prepareParentDirectory(keyPath);
            if (Files.isSymbolicLink(keyPath)) {
                throw new IOException("Install key path must not be a symbolic link");
            }
            if (Files.notExists(keyPath, LinkOption.NOFOLLOW_LINKS)) {
                byte[] bytes = new byte[KEY_BYTES];
                random.nextBytes(bytes);
                String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
                // Written whole beside the key, then moved into place, so a crash never leaves a
                // partial key that would stop the next start.
                Path pending = Files.createTempFile(keyPath.getParent(), "install-key", ".tmp",
                        PosixFilePermissions.asFileAttribute(FILE_PERMISSIONS));
                try {
                    Files.writeString(pending, encoded, StandardCharsets.US_ASCII, StandardOpenOption.WRITE);
                    Files.move(pending, keyPath, StandardCopyOption.ATOMIC_MOVE);
                } finally {
                    Files.deleteIfExists(pending);
                }
            }
            if (!Files.isRegularFile(keyPath, LinkOption.NOFOLLOW_LINKS)
                    || !Files.getPosixFilePermissions(keyPath, LinkOption.NOFOLLOW_LINKS)
                            .equals(FILE_PERMISSIONS)) {
                throw new IOException("Install key must be an owner-only regular file");
            }
            String stored = Files.readString(keyPath, StandardCharsets.US_ASCII);
            if (!KEY_PATTERN.matcher(stored).matches()) {
                throw new IOException("Install key is malformed");
            }
            return new InstallKey(stored);
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    /** Whether {@code candidate} is this key, compared in constant time. */
    public boolean matches(String candidate) {
        if (candidate == null || !KEY_PATTERN.matcher(candidate).matches()) {
            return false;
        }
        return MessageDigest.isEqual(value, candidate.getBytes(StandardCharsets.US_ASCII));
    }

    /** The key's text, for the install cookie and the start link only. */
    String value() {
        return new String(value, StandardCharsets.US_ASCII);
    }

    private static void prepareParentDirectory(Path keyPath) throws IOException {
        Path parent = keyPath.getParent();
        if (parent == null) {
            throw new IOException("Install key must have a parent directory");
        }
        if (Files.isSymbolicLink(parent)) {
            throw new IOException("Install key directory must not be a symbolic link");
        }
        if (Files.notExists(parent, LinkOption.NOFOLLOW_LINKS)) {
            Files.createDirectories(parent, PosixFilePermissions.asFileAttribute(DIRECTORY_PERMISSIONS));
        }
        if (!Files.isDirectory(parent, LinkOption.NOFOLLOW_LINKS)
                || !Files.getPosixFilePermissions(parent, LinkOption.NOFOLLOW_LINKS)
                        .equals(DIRECTORY_PERMISSIONS)) {
            throw new IOException("Install key directory must be owner-only");
        }
    }
}
