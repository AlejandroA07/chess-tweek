package com.chesstweek.gamereview;

import java.nio.file.Path;

public interface EngineHealth {

    /** Locates the binary without starting it, reporting the last health result for it. */
    EngineStatus status();

    /** Starts the binary, completes a bounded UCI handshake, and always stops the process. */
    EngineStatus check();

    /**
     * Checks {@code file} with the same handshake and, only when it answers as Stockfish, keeps it
     * as the owner's choice (Part 3.2). Otherwise the choice is unchanged and the status says why.
     * {@code file} must be absolute and normalized.
     */
    EngineStatus choose(Path file);

    /** Forgets the owner's choice, so the app finds Stockfish itself again. */
    EngineStatus forgetChoice();
}
