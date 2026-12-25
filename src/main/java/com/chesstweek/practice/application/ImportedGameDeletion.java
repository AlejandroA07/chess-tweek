package com.chesstweek.practice.application;

import org.springframework.stereotype.Component;

import com.chesstweek.games.api.GameDeletionListener;
import com.chesstweek.games.api.GameRef;

/** A game deleted in its own view also leaves its import. */
@Component
class ImportedGameDeletion implements GameDeletionListener {

    private final ImportStore store;

    ImportedGameDeletion(ImportStore store) {
        this.store = store;
    }

    @Override
    public void deleting(String accountId, GameRef game) {
        if (game.source() == GameRef.Source.IMPORT) {
            store.removeGame(accountId, game.id());
        }
    }
}
