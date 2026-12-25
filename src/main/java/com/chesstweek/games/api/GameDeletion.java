package com.chesstweek.games.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * Deleting stored games and putting them back (docs/specs/game-test-mode.md, decision 6). A deleted
 * game loses its analysis, its star and everything other modules made from it
 * ({@link GameDeletionListener}); only the game itself is remembered, so a retrieval skips it and
 * the owner can restore it. An imported game is not remembered: it is pasted again instead.
 */
public interface GameDeletion {

    /** The most deleted games one page lists. */
    int MAX_PAGE = 50;

    DeleteOutcome delete(String accountId, GameRef game);

    /** The account's deleted games, the most recently deleted first. */
    DeletedPage deleted(String accountId, int offset, int limit);

    /** Whether the game is among the account's deleted games. */
    boolean isDeleted(String accountId, GameRef game);

    /** Puts a deleted game back, without analysis or puzzles; false when it is not a deleted game. */
    boolean restore(String accountId, GameRef game);

    enum DeleteOutcome {
        DELETED,
        /** Not a stored game of this account. */
        NOT_FOUND,
        /** The game is being analyzed; the analysis has to finish or be canceled first. */
        ANALYSIS_RUNNING
    }

    record DeletedPage(int total, List<DeletedGame> games) {

        public DeletedPage {
            games = List.copyOf(games);
        }
    }

    record DeletedGame(
            GameRef ref,
            Instant playedAt,
            CatalogGame.Result result,
            CatalogGame.Color ownerColor,
            String opponentName,
            Instant deletedAt) {

        public DeletedGame {
            Objects.requireNonNull(ref);
            Objects.requireNonNull(playedAt);
            Objects.requireNonNull(result);
            Objects.requireNonNull(ownerColor);
            Objects.requireNonNull(opponentName);
            Objects.requireNonNull(deletedAt);
        }
    }
}
