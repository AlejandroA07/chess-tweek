package com.chesstweek.games.api;

public interface EngineHealth {

    /** Locates the binary without starting it, reporting the last health result for it. */
    EngineStatus status();

    /** Starts the binary, completes a bounded UCI handshake, and always stops the process. */
    EngineStatus check();

    /** Whether the engine in an open page of the app answers now, as the Mac's own does not work. */
    boolean browserStandsIn();
}
