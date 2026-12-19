package com.chesstweek.gamereview.internal.engine;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import com.chesstweek.gamereview.EngineStatus;

/**
 * Finds the Stockfish binary, in the order the owner decided (decision 23,
 * {@code docs/specs/platform-upgrade.md} Part 3.2): the file chosen in Settings, else the
 * configured path, else the first {@code stockfish} on the system PATH, else Homebrew's places on
 * Apple silicon and Intel Macs. A chosen or configured file is the only one tried, so a missing
 * one is reported instead of quietly replaced. Every candidate must be an absolute path to an
 * executable regular file, and a Homebrew place must resolve into its own Stockfish cellar. Being
 * found is not trusted: each launch must still answer the UCI handshake as Stockfish.
 */
final class StockfishLocator {

    static final Path HOMEBREW_BINARY = Path.of("/opt/homebrew/bin/stockfish");
    static final Path HOMEBREW_CELLAR = Path.of("/opt/homebrew/Cellar/stockfish");
    static final Path INTEL_HOMEBREW_BINARY = Path.of("/usr/local/bin/stockfish");
    static final Path INTEL_HOMEBREW_CELLAR = Path.of("/usr/local/Cellar/stockfish");
    private static final String BINARY_NAME = "stockfish";

    private final Supplier<Optional<Path>> chosen;
    private final Path configured;
    private final List<Path> searchPath;
    private final List<StandardPlace> standardPlaces;

    StockfishLocator(
            Supplier<Optional<Path>> chosen,
            Path configured,
            List<Path> searchPath,
            List<StandardPlace> standardPlaces) {
        this.chosen = chosen;
        this.configured = configured;
        this.searchPath = List.copyOf(searchPath);
        this.standardPlaces = List.copyOf(standardPlaces);
    }

    /** Without a Settings choice or a PATH search, as the app worked before Part 3.2. */
    StockfishLocator(Path configured, Path standardBinary, Path standardCellar) {
        this(Optional::empty, configured, List.of(),
                standardBinary == null ? List.of() : List.of(new StandardPlace(standardBinary, standardCellar)));
    }

    static StockfishLocator onThisMac(
            Supplier<Optional<Path>> chosen, Path configured, String systemPath) {
        return new StockfishLocator(chosen, configured, searchPath(systemPath), List.of(
                new StandardPlace(HOMEBREW_BINARY, HOMEBREW_CELLAR),
                new StandardPlace(INTEL_HOMEBREW_BINARY, INTEL_HOMEBREW_CELLAR)));
    }

    /** The absolute directories of a PATH value, in order; relative and invalid entries are skipped. */
    static List<Path> searchPath(String systemPath) {
        var directories = new ArrayList<Path>();
        if (systemPath == null) {
            return directories;
        }
        for (String entry : systemPath.split(":")) {
            try {
                Path directory = Path.of(entry);
                if (directory.isAbsolute() && !directories.contains(directory.normalize())) {
                    directories.add(directory.normalize());
                }
            } catch (InvalidPathException exception) {
                // An entry that is not a path is not a place to look.
            }
        }
        return directories;
    }

    Location locate() {
        Optional<Path> choice = chosen.get();
        if (choice.isPresent()) {
            return inspectFile(choice.get());
        }
        if (configured != null) {
            return inspectFile(configured);
        }
        Location unusable = null;
        for (Path directory : searchPath) {
            Location found = inspect(directory.resolve(BINARY_NAME), null);
            if (found.usable()) {
                return found;
            }
            if (unusable == null && found.state() == EngineStatus.State.NOT_EXECUTABLE) {
                unusable = found;
            }
        }
        for (StandardPlace place : standardPlaces) {
            Location found = inspect(place.binary(), place.cellar());
            if (found.usable()) {
                return found;
            }
            if (unusable == null && found.state() == EngineStatus.State.NOT_EXECUTABLE) {
                unusable = found;
            }
        }
        if (unusable != null) {
            return unusable;
        }
        Path expected = standardPlaces.isEmpty() ? null : standardPlaces.getFirst().binary();
        return Location.unavailable(EngineStatus.State.NOT_INSTALLED, expected);
    }

    /** One file named by the owner: it must be an absolute path to an executable regular file. */
    static Location inspectFile(Path file) {
        if (!file.isAbsolute()) {
            return Location.unavailable(EngineStatus.State.NOT_EXECUTABLE, file);
        }
        return inspect(file, null);
    }

    private static Location inspect(Path candidate, Path requiredRoot) {
        if (!Files.exists(candidate, LinkOption.NOFOLLOW_LINKS)) {
            return Location.unavailable(EngineStatus.State.NOT_INSTALLED, candidate);
        }
        try {
            Path real = candidate.toRealPath();
            boolean accepted = Files.isRegularFile(real)
                    && Files.isExecutable(real)
                    && (requiredRoot == null || real.startsWith(realRoot(requiredRoot)));
            return accepted
                    ? new Location(EngineStatus.State.NOT_CHECKED, candidate, real)
                    : Location.unavailable(EngineStatus.State.NOT_EXECUTABLE, candidate);
        } catch (IOException exception) {
            return Location.unavailable(EngineStatus.State.NOT_INSTALLED, candidate);
        }
    }

    private static Path realRoot(Path root) throws IOException {
        return Files.exists(root) ? root.toRealPath() : root;
    }

    /** A Homebrew link and the cellar its target must resolve into. */
    record StandardPlace(Path binary, Path cellar) {}

    /** {@code executable} is the resolved binary to launch, or null when none is usable. */
    record Location(EngineStatus.State state, Path displayed, Path executable) {

        static Location unavailable(EngineStatus.State state, Path displayed) {
            return new Location(state, displayed, null);
        }

        boolean usable() {
            return executable != null;
        }
    }
}
