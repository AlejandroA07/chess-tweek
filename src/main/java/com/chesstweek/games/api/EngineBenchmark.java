package com.chesstweek.games.api;

import java.util.Optional;

public interface EngineBenchmark {

    /** The newest profile of the engine that answers now, if it was ever measured. */
    Optional<EngineProfile> currentProfile();

    /** Whether engine tasks can run: a benchmark was made, or the browser's engine stands in. */
    boolean canSearch();

    /** Runs the fixed benchmark on a ready Stockfish and stores a new profile when it succeeds. */
    BenchmarkResult run();

    /**
     * {@code engine} is the handshake status. {@code profile} is the new stored profile, or null
     * when the engine was unavailable or the benchmark did not complete.
     */
    record BenchmarkResult(EngineStatus engine, EngineProfile profile) {}
}
