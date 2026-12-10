package com.chesstweek.training.internal.performance;

import java.time.Clock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import com.chesstweek.training.internal.persistence.JdbcOpeningsPuzzleStore;

/**
 * Builds the Openings Puzzles index at startup when it was never built or was built with other
 * rules (rules version, rating range, or own-card threshold). Every later Puzzle import rebuilds it
 * as well, so an unchanged library and unchanged rules cost one query per start.
 */
@Component
class OpeningsPuzzleIndexRefresh implements ApplicationRunner {

    private static final Logger LOGGER = LoggerFactory.getLogger(OpeningsPuzzleIndexRefresh.class);

    private final JdbcOpeningsPuzzleStore store;
    private final Clock clock = Clock.systemUTC();

    OpeningsPuzzleIndexRefresh(JdbcOpeningsPuzzleStore store) {
        this.store = store;
    }

    @Override
    public void run(ApplicationArguments arguments) {
        try {
            if (store.current()) {
                return;
            }
            long started = clock.millis();
            store.rebuild(started);
            LOGGER.info("Built the Openings Puzzles index in {} ms", clock.millis() - started);
        } catch (RuntimeException exception) {
            // An outdated index only affects Openings Puzzles; it must never stop the application starting.
            LOGGER.warn("Could not build the Openings Puzzles index: {}", exception.getClass().getSimpleName());
        }
    }
}
