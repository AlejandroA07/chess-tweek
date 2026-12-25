package com.chesstweek.puzzles.application;

import org.springframework.stereotype.Component;

import com.chesstweek.games.api.GameDeletionListener;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.puzzles.api.OwnPuzzleRemoval;

/** A deleted game takes its Own Puzzles with it (docs/specs/game-test-mode.md, decision 6). */
@Component
class OwnPuzzleGameDeletion implements GameDeletionListener {

    private final OwnPuzzleRemoval removal;

    OwnPuzzleGameDeletion(OwnPuzzleRemoval removal) {
        this.removal = removal;
    }

    @Override
    public void deleting(String accountId, GameRef game) {
        removal.removeGame(accountId, game);
    }
}
