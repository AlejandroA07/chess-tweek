package com.chesstweek.games.application;

import java.time.Clock;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.games.api.GameAnalysis;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameDeletionListener;
import com.chesstweek.games.api.GameRef;

/**
 * Deletes and restores the owner's games. An analysis that starts while its game is being deleted
 * stores nothing: its versions refer to the game's row.
 */
@Service
class GameDeletionService implements GameDeletion {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    private final DeletedGameStore store;
    private final GameAnalysis analysis;
    private final List<GameDeletionListener> listeners;
    private final Clock clock;

    @Autowired
    GameDeletionService(DeletedGameStore store, GameAnalysis analysis, List<GameDeletionListener> listeners) {
        this(store, analysis, listeners, Clock.systemUTC());
    }

    GameDeletionService(
            DeletedGameStore store, GameAnalysis analysis, List<GameDeletionListener> listeners, Clock clock) {
        this.store = store;
        this.analysis = analysis;
        this.listeners = List.copyOf(listeners);
        this.clock = clock;
    }

    @Override
    public DeleteOutcome delete(String accountId, GameRef game) {
        require(accountId, game);
        boolean analyzing = analysis.current(accountId)
                .filter(job -> job.state() == GameAnalysis.State.RUNNING && job.game().equals(game))
                .isPresent();
        if (analyzing) {
            return DeleteOutcome.ANALYSIS_RUNNING;
        }
        boolean deleted = store.delete(accountId, game, clock.instant(),
                () -> listeners.forEach(listener -> listener.deleting(accountId, game)));
        return deleted ? DeleteOutcome.DELETED : DeleteOutcome.NOT_FOUND;
    }

    @Override
    public DeletedPage deleted(String accountId, int offset, int limit) {
        requireAccount(accountId);
        if (offset < 0 || limit < 1 || limit > MAX_PAGE) {
            throw new IllegalArgumentException("Page is invalid");
        }
        return store.page(accountId, offset, limit);
    }

    @Override
    public boolean isDeleted(String accountId, GameRef game) {
        require(accountId, game);
        return store.contains(accountId, game);
    }

    @Override
    public boolean restore(String accountId, GameRef game) {
        require(accountId, game);
        return store.restore(accountId, game);
    }

    private static void require(String accountId, GameRef game) {
        requireAccount(accountId);
        if (game == null) {
            throw new IllegalArgumentException("Game is required");
        }
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
    }
}
