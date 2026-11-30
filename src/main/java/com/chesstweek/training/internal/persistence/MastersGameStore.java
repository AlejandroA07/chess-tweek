package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.Optional;

/** Saved Lichess Masters games: the validated game as JSON, keyed by its Lichess id. */
public interface MastersGameStore {

    Optional<String> find(String gameId);

    /** Stores or replaces a game, then keeps at most {@code maxGames}, dropping the oldest. */
    void put(String gameId, String gameJson, Instant fetchedAt, int maxGames);
}
