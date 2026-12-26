package com.chesstweek.puzzles.application;

import java.io.InputStream;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * The Puzzle corpus import the worker is running: cancellation, live progress, and the open
 * download body, which cancelling or the stall watchdog closes. Moved from
 * {@link PuzzleCorpusService}.
 */
final class ActiveImport {
    final long importId;
    /** Set when Puzzles are removed to give their space back. */
    volatile boolean compactAfter;
    final AtomicBoolean cancelled = new AtomicBoolean();
    final AtomicLong consumed = new AtomicLong();
    final AtomicLong downloaded = new AtomicLong();
    volatile InputStream body;
    volatile long lastRead;

    ActiveImport(long importId) {
        this.importId = importId;
    }
}
