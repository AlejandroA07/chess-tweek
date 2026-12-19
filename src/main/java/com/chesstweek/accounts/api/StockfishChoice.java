package com.chesstweek.accounts.api;

import java.nio.file.Path;
import java.util.Optional;

/**
 * The Stockfish file the owner chose in Settings, for this copy (platform upgrade Part 3.2). It
 * takes the place of the one the app would find itself, and is saved only after it answered as
 * Stockfish (owner decisions 23 and 24, {@code docs/specs/platform-upgrade.md}).
 */
public interface StockfishChoice {

    /** The longest path accepted, in characters. */
    int MAX_PATH_LENGTH = 1024;

    /** The chosen file, or empty when the app finds Stockfish itself. */
    Optional<Path> chosen();

    /** Keeps {@code file}, which {@link #isValidPath} must accept, as the chosen Stockfish. */
    void choose(Path file);

    /** Forgets the chosen file, so the app finds Stockfish itself again. */
    void clear();

    /** Whether {@code file} is an absolute, normalized path of an accepted length. */
    static boolean isValidPath(Path file) {
        if (file == null || !file.isAbsolute() || !file.equals(file.normalize())) {
            return false;
        }
        int length = file.toString().length();
        return length >= 2 && length <= MAX_PATH_LENGTH;
    }
}
