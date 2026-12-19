package com.chesstweek.gamereview.internal.engine;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.gamereview.EngineStatus;

import static org.assertj.core.api.Assertions.assertThat;

class StockfishLocatorTest {

    @Test
    void acceptsTheHomebrewLinkIntoTheStockfishCellar(@TempDir Path directory) throws Exception {
        var location = StockfishHealthServiceTest.locator(directory).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_CHECKED);
        assertThat(location.displayed()).isEqualTo(directory.resolve("bin/stockfish"));
        assertThat(location.executable())
                .isEqualTo(directory.resolve("Cellar/stockfish/17.1/bin/stockfish").toRealPath());
    }

    @Test
    void reportsAMissingStandardBinary(@TempDir Path directory) {
        var location = new StockfishLocator(
                null, directory.resolve("bin/stockfish"), directory.resolve("Cellar/stockfish"))
                .locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_INSTALLED);
        assertThat(location.usable()).isFalse();
    }

    @Test
    void rejectsAStandardLinkThatLeavesTheStockfishCellar(@TempDir Path directory)
            throws Exception {
        Path elsewhere = executable(directory.resolve("elsewhere/stockfish"));
        Path link = directory.resolve("bin/stockfish");
        Files.createDirectories(link.getParent());
        Files.createSymbolicLink(link, elsewhere);
        Files.createDirectories(directory.resolve("Cellar/stockfish"));

        var location = new StockfishLocator(null, link, directory.resolve("Cellar/stockfish"))
                .locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_EXECUTABLE);
        assertThat(location.usable()).isFalse();
    }

    @Test
    void rejectsANonExecutableOrDirectoryTarget(@TempDir Path directory) throws Exception {
        Path plain = directory.resolve("plain/stockfish");
        Files.createDirectories(plain.getParent());
        Files.createFile(plain);
        Path folder = Files.createDirectories(directory.resolve("folder/stockfish"));

        assertThat(new StockfishLocator(plain, null, null).locate().state())
                .isEqualTo(EngineStatus.State.NOT_EXECUTABLE);
        assertThat(new StockfishLocator(folder, null, null).locate().state())
                .isEqualTo(EngineStatus.State.NOT_EXECUTABLE);
    }

    @Test
    void acceptsAConfiguredAbsoluteExecutableAnywhere(@TempDir Path directory) throws Exception {
        Path configured = executable(directory.resolve("custom/stockfish"));

        var location = new StockfishLocator(configured, null, null).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_CHECKED);
        assertThat(location.executable()).isEqualTo(configured.toRealPath());
    }

    @Test
    void rejectsARelativeConfiguredPath() {
        var location = new StockfishLocator(Path.of("stockfish"), null, null).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_EXECUTABLE);
        assertThat(location.usable()).isFalse();
    }

    @Test
    void reportsAMissingConfiguredBinary(@TempDir Path directory) {
        var location = new StockfishLocator(directory.resolve("missing"), null, null).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_INSTALLED);
    }

    @Test
    void findsTheFirstExecutableStockfishOnThePath(@TempDir Path directory) throws Exception {
        Path plain = directory.resolve("first/stockfish");
        Files.createDirectories(plain.getParent());
        Files.createFile(plain);
        Path second = executable(directory.resolve("second/stockfish"));
        executable(directory.resolve("third/stockfish"));

        var location = new StockfishLocator(Optional::empty, null,
                List.of(directory.resolve("empty"), plain.getParent(), second.getParent(),
                        directory.resolve("third")),
                List.of()).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_CHECKED);
        assertThat(location.displayed()).isEqualTo(second);
    }

    @Test
    void triesThePathBeforeHomebrew(@TempDir Path directory) throws Exception {
        StockfishHealthServiceTest.locator(directory);
        Path onPath = executable(directory.resolve("tools/stockfish"));

        var location = new StockfishLocator(Optional::empty, null, List.of(onPath.getParent()),
                List.of(homebrew(directory))).locate();

        assertThat(location.displayed()).isEqualTo(onPath);
    }

    @Test
    void fallsBackToHomebrewWhenThePathHasNoStockfish(@TempDir Path directory) throws Exception {
        StockfishHealthServiceTest.locator(directory);

        var location = new StockfishLocator(Optional::empty, null, List.of(directory.resolve("tools")),
                List.of(new StockfishLocator.StandardPlace(directory.resolve("intel/bin/stockfish"),
                        directory.resolve("intel/Cellar/stockfish")), homebrew(directory))).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_CHECKED);
        assertThat(location.displayed()).isEqualTo(directory.resolve("bin/stockfish"));
    }

    @Test
    void reportsAFoundButUnusableFileWhenNothingUsableExists(@TempDir Path directory) throws Exception {
        Path plain = directory.resolve("tools/stockfish");
        Files.createDirectories(plain.getParent());
        Files.createFile(plain);

        var location = new StockfishLocator(Optional::empty, null, List.of(plain.getParent()),
                List.of(homebrew(directory))).locate();

        assertThat(location.state()).isEqualTo(EngineStatus.State.NOT_EXECUTABLE);
        assertThat(location.displayed()).isEqualTo(plain);
    }

    @Test
    void theChosenFileWinsAndIsNeverQuietlyReplaced(@TempDir Path directory) throws Exception {
        StockfishHealthServiceTest.locator(directory);
        Path configured = executable(directory.resolve("configured/stockfish"));
        Path chosen = executable(directory.resolve("chosen/my-engine"));
        Path missing = directory.resolve("gone/stockfish");

        assertThat(new StockfishLocator(() -> Optional.of(chosen), configured, List.of(),
                List.of(homebrew(directory))).locate().displayed()).isEqualTo(chosen);
        var gone = new StockfishLocator(() -> Optional.of(missing), configured, List.of(),
                List.of(homebrew(directory))).locate();
        assertThat(gone.state()).isEqualTo(EngineStatus.State.NOT_INSTALLED);
        assertThat(gone.displayed()).isEqualTo(missing);
        assertThat(new StockfishLocator(Optional::empty, configured, List.of(),
                List.of(homebrew(directory))).locate().displayed()).isEqualTo(configured);
    }

    @Test
    void keepsOnlyAbsolutePathEntriesOnce() {
        assertThat(StockfishLocator.searchPath("/opt/homebrew/bin::bin:.:/usr/bin/../bin:/usr/bin"))
                .containsExactly(Path.of("/opt/homebrew/bin"), Path.of("/usr/bin"));
        assertThat(StockfishLocator.searchPath(null)).isEmpty();
    }

    @Test
    void looksInBothHomebrewPlacesOnThisMac() {
        var locator = StockfishLocator.onThisMac(Optional::empty, null, "");

        assertThat(locator.locate().displayed()).isIn(
                StockfishLocator.HOMEBREW_BINARY, StockfishLocator.INTEL_HOMEBREW_BINARY);
    }

    private static StockfishLocator.StandardPlace homebrew(Path directory) {
        return new StockfishLocator.StandardPlace(
                directory.resolve("bin/stockfish"), directory.resolve("Cellar/stockfish"));
    }

    private static Path executable(Path path) throws Exception {
        Files.createDirectories(path.getParent());
        return Files.createFile(path, PosixFilePermissions.asFileAttribute(
                PosixFilePermissions.fromString("rwxr-xr-x")));
    }
}
