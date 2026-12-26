package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.chesstweek.puzzles.application.OpeningsPuzzleStore;
import com.chesstweek.shared.database.MaintenanceLock;

/**
 * Builds the Openings Puzzles index at startup when it was never built or was built with other
 * rules (rules version, rating range, or catalogue); see docs/specs/platform-upgrade.md, Phase 4,
 * Startup. Every later Puzzle import rebuilds it as well, so an unchanged library and unchanged
 * rules cost one query per start.
 *
 * <p>Tactic patterns and Study this variation read their ratings and quality from the same library
 * filter but record no rules of their own, so every index is rebuilt together, as an import does.
 *
 * <p>A small library (the built-in Puzzles) is built at once, before the web server starts, in
 * milliseconds. A downloaded library takes a few seconds, so it is built in the background once
 * the application is ready: the server opens at once, and from the first request the index is
 * reported as {@link #preparing} until it is built. The build takes its turn with imports through
 * the {@link MaintenanceLock}. A failure is logged and never stops the application; the next start
 * tries again.
 */
@Component
class OpeningsPuzzleIndexRefresh implements SmartInitializingSingleton, DisposableBean {

    /** Up to this many Puzzles the index is built before the server starts; the built-in library is far smaller. */
    static final int BACKGROUND_FROM_PUZZLES = 10_000;

    private static final Logger LOGGER = LoggerFactory.getLogger(OpeningsPuzzleIndexRefresh.class);
    /** How long shutdown waits for a build in progress, which takes a few seconds. */
    private static final Duration SHUTDOWN_WAIT = Duration.ofSeconds(30);

    private final OpeningsPuzzleStore store;
    private final PuzzleLibraryStore library;
    private final MaintenanceLock maintenance;
    private final int backgroundFromPuzzles;
    private final Clock clock = Clock.systemUTC();
    private volatile boolean preparing;
    private volatile boolean stopping;
    private volatile Thread worker;

    @Autowired
    OpeningsPuzzleIndexRefresh(
            OpeningsPuzzleStore store, PuzzleLibraryStore library, MaintenanceLock maintenance) {
        this(store, library, maintenance, BACKGROUND_FROM_PUZZLES);
    }

    OpeningsPuzzleIndexRefresh(OpeningsPuzzleStore store, PuzzleLibraryStore library,
            MaintenanceLock maintenance, int backgroundFromPuzzles) {
        this.store = store;
        this.library = library;
        this.maintenance = maintenance;
        this.backgroundFromPuzzles = backgroundFromPuzzles;
    }

    /** Whether the index is being built in the background; the Openings Puzzles pages say so meanwhile. */
    boolean preparing() {
        return preparing;
    }

    @Override
    public void afterSingletonsInstantiated() {
        try {
            if (store.current()) {
                return;
            }
            if (store.libraryLargerThan(backgroundFromPuzzles)) {
                preparing = true;
            } else {
                rebuild();
            }
        } catch (RuntimeException exception) {
            // An outdated index only affects Openings Puzzles; it must never stop the application starting.
            LOGGER.warn("Could not build the Openings Puzzles index: {}", exception.getClass().getSimpleName());
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    void applicationReady() {
        if (preparing && !stopping) {
            worker = Thread.ofPlatform().daemon().name("openings-puzzle-index").start(this::refresh);
        }
    }

    @Override
    public void destroy() throws InterruptedException {
        stopping = true;
        Thread running = worker;
        if (running != null) {
            running.join(SHUTDOWN_WAIT);
        }
    }

    private void refresh() {
        try {
            maintenance.run(() -> {
                // An import that took its turn first has rebuilt it already.
                if (!stopping && !store.current()) {
                    rebuild();
                }
            });
        } catch (RuntimeException exception) {
            // An outdated index only affects Openings Puzzles; the next start tries again.
            LOGGER.warn("Could not build the Openings Puzzles index: {}", exception.getClass().getSimpleName());
        } finally {
            preparing = false;
        }
    }

    private void rebuild() {
        long started = clock.millis();
        library.refreshIndexes();
        LOGGER.info("Rebuilt the Puzzle indexes in {} ms", clock.millis() - started);
    }
}
