package com.chesstweek.games.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * Stores the owner's imported games, so each opens in the game view with its analysis and Test mode
 * (docs/specs/imported-page.md). They are their own source, which every list and statistic outside
 * the Imported page leaves out.
 */
public interface ImportedGameArchive {

    /** Stores the games, in the caller's transaction, and returns their references in the same order. */
    List<GameRef> store(String accountId, List<ImportedGame> games, Instant importedAt);

    /**
     * A standard game from the usual starting position: its legal moves in standard SAN, at least one.
     * {@code whiteResult} is a draw when the PGN gives no result; the Imported page shows what it said.
     */
    record ImportedGame(
            String black, Integer blackRating, List<String> movesSan, CatalogGame.Result whiteResult) {

        public ImportedGame {
            Objects.requireNonNull(black);
            Objects.requireNonNull(whiteResult);
            movesSan = List.copyOf(movesSan);
            if (movesSan.isEmpty()) {
                throw new IllegalArgumentException("An imported game has moves");
            }
        }
    }
}
