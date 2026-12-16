package com.chesstweek.web;

import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class InstallKeyTest {

    @TempDir
    Path folder;

    @Test
    void theFirstStartCreatesAnOwnerOnlyKeyThatLaterStartsReuse() throws Exception {
        Path path = folder.resolve("var/install.key");

        InstallKey first = InstallKey.loadOrCreate(path, new SecureRandom());
        InstallKey second = InstallKey.loadOrCreate(path, new SecureRandom());

        assertThat(first.value()).matches("[A-Za-z0-9_-]{43}");
        assertThat(second.matches(first.value())).isTrue();
        assertThat(PosixFilePermissions.toString(Files.getPosixFilePermissions(path))).isEqualTo("rw-------");
        assertThat(PosixFilePermissions.toString(Files.getPosixFilePermissions(path.getParent())))
                .isEqualTo("rwx------");
    }

    @Test
    void twoInstallsGetDifferentKeys() {
        InstallKey one = InstallKey.loadOrCreate(folder.resolve("a/install.key"), new SecureRandom());
        InstallKey other = InstallKey.loadOrCreate(folder.resolve("b/install.key"), new SecureRandom());

        assertThat(one.matches(other.value())).isFalse();
    }

    @Test
    void onlyTheExactKeyMatches() {
        InstallKey key = InstallKey.loadOrCreate(folder.resolve("var/install.key"), new SecureRandom());
        String value = key.value();
        String changed = (value.charAt(0) == 'A' ? 'B' : 'A') + value.substring(1);

        assertThat(key.matches(value)).isTrue();
        assertThat(key.matches(changed)).isFalse();
        assertThat(key.matches(value + "A")).isFalse();
        assertThat(key.matches(value.substring(1))).isFalse();
        assertThat(key.matches("")).isFalse();
        assertThat(key.matches(null)).isFalse();
    }

    @Test
    void aKeyFileOthersCanReadIsRefused() throws Exception {
        Path path = folder.resolve("var/install.key");
        InstallKey.loadOrCreate(path, new SecureRandom());
        Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-r--r--"));

        assertThatThrownBy(() -> InstallKey.loadOrCreate(path, new SecureRandom()))
                .isInstanceOf(UncheckedIOException.class);
    }

    @Test
    void aFolderOthersCanReadIsRefused() throws Exception {
        Path shared = Files.createDirectory(folder.resolve("var"));
        Files.setPosixFilePermissions(shared, PosixFilePermissions.fromString("rwxr-xr-x"));

        assertThatThrownBy(() -> InstallKey.loadOrCreate(shared.resolve("install.key"), new SecureRandom()))
                .isInstanceOf(UncheckedIOException.class);
    }

    @Test
    void aSymbolicLinkInPlaceOfTheKeyIsRefused() throws Exception {
        Path var = Files.createDirectory(folder.resolve("var"),
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
        Path elsewhere = Files.writeString(folder.resolve("elsewhere"), "A".repeat(43));
        Files.createSymbolicLink(var.resolve("install.key"), elsewhere);

        assertThatThrownBy(() -> InstallKey.loadOrCreate(var.resolve("install.key"), new SecureRandom()))
                .isInstanceOf(UncheckedIOException.class);
    }

    @Test
    void aMalformedKeyFileIsRefused() throws Exception {
        Path var = Files.createDirectory(folder.resolve("var"),
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
        Path path = Files.createFile(var.resolve("install.key"),
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
        Files.writeString(path, "not a key");

        assertThatThrownBy(() -> InstallKey.loadOrCreate(path, new SecureRandom()))
                .isInstanceOf(UncheckedIOException.class);
    }
}
