package com.chesstweek.shared.database;

import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

/**
 * One turn at a time for the long writes of derived data: a Puzzle import and the index rebuilds
 * it triggers, and the same rebuilds when they run in the background after startup
 * (docs/specs/platform-upgrade.md, Phase 4, Startup). SQLite has a single writer, so two of these
 * at once would leave one waiting on the database until it gives up; taking a turn here first,
 * before the transaction starts, makes the second wait for the first instead. Never take it inside
 * a transaction that has already written, or the turn holder could wait on that writer.
 */
@Component
public final class MaintenanceLock {

    private final ReentrantLock lock = new ReentrantLock();

    /** Runs the work once no other maintenance is running, and returns its result. */
    public <T> T call(Supplier<T> work) {
        lock.lock();
        try {
            return work.get();
        } finally {
            lock.unlock();
        }
    }

    /** Runs the work once no other maintenance is running. */
    public void run(Runnable work) {
        call(() -> {
            work.run();
            return null;
        });
    }
}
