package com.chesstweek.training.internal.guidedgame;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import com.chesstweek.training.GuidedGames;

/**
 * A Guided Game is discarded unless the owner saves it (owner decision, 2026-12-03). The page
 * deletes an unsaved game when it is left; this removes any that a closed browser or a stopped
 * application left behind, when the application starts.
 */
@Component
class GuidedGameStartupCleanup implements ApplicationRunner {

    private static final Logger LOGGER = LoggerFactory.getLogger(GuidedGameStartupCleanup.class);

    private final GuidedGames games;

    GuidedGameStartupCleanup(GuidedGames games) {
        this.games = games;
    }

    @Override
    public void run(ApplicationArguments arguments) {
        try {
            int discarded = games.discardUnsaved();
            if (discarded > 0) {
                LOGGER.info("Discarded {} unsaved Guided Games", discarded);
            }
        } catch (RuntimeException exception) {
            // Leftover unsaved games are harmless; they must never stop the application starting.
            LOGGER.warn("Could not discard unsaved Guided Games: {}", exception.getClass().getSimpleName());
        }
    }
}
