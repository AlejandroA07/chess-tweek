package com.chesstweek.games.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * Stores a finished game against the bot in Games, as its own source (docs/specs/bot-games.md,
 * decision 5): from then on it is an ordinary stored game, to analyze, review, and delete.
 */
public interface BotGameArchive {

    /** Stores the game, in the caller's transaction, and returns its reference in Games. */
    GameRef store(String accountId, FinishedGame game);

    /**
     * A finished game from the standard start with at least one move. {@code rating} is null at full
     * strength; {@code rated} says that the game counted at its rating. {@code clocks} is the mover's
     * time left after each move, in hundredths of a second.
     * A game without a clock has no {@code initialSeconds} and no clocks.
     */
    record FinishedGame(
            CatalogGame.Color ownerColor,
            Integer rating,
            boolean rated,
            Integer initialSeconds,
            List<String> movesUci,
            List<Integer> clocks,
            CatalogGame.Status status,
            CatalogGame.Result ownerResult,
            Instant startedAt,
            Instant finishedAt) {

        public FinishedGame {
            Objects.requireNonNull(ownerColor);
            movesUci = List.copyOf(movesUci);
            clocks = List.copyOf(clocks);
            Objects.requireNonNull(status);
            Objects.requireNonNull(ownerResult);
            Objects.requireNonNull(startedAt);
            Objects.requireNonNull(finishedAt);
            boolean clocked = initialSeconds != null;
            if (movesUci.isEmpty() || clocks.size() != (clocked ? movesUci.size() : 0)
                    || (clocked && initialSeconds <= 0)) {
                throw new IllegalArgumentException("A finished game has moves, and a clock for each or for none");
            }
        }
    }
}
