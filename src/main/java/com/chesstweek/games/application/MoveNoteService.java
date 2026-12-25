package com.chesstweek.games.application;

import java.time.Clock;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.MoveNotes;

/** Keeps the owner's notes at the moves they played themselves. */
@Service
class MoveNoteService implements MoveNotes {

    private final GameLookup games;
    private final MoveNoteStore store;
    private final Clock clock = Clock.systemUTC();

    MoveNoteService(GameLookup games, MoveNoteStore store) {
        this.games = games;
        this.store = store;
    }

    @Override
    public Optional<List<Note>> notes(String accountId, GameRef game) {
        return games.find(accountId, game).map(stored -> store.notes(accountId, game));
    }

    @Override
    public SaveOutcome save(String accountId, GameRef gameRef, Note note) {
        CatalogGame game = games.find(accountId, gameRef).orElse(null);
        if (game == null) {
            return SaveOutcome.GAME_NOT_FOUND;
        }
        if (!isOwnerMove(game, note.ply())) {
            return SaveOutcome.NOT_OWNER_MOVE;
        }
        if (note.isEmpty()) {
            store.remove(accountId, gameRef, note.ply());
        } else {
            store.replace(accountId, gameRef, note, clock.millis());
        }
        return SaveOutcome.SAVED;
    }

    /** Only standard games are reviewed; in them White plays the odd plies. */
    private static boolean isOwnerMove(CatalogGame game, int ply) {
        String moves = game.movesSan().strip();
        int plies = moves.isEmpty() ? 0 : moves.split("\\s+").length;
        return game.analysisEligible() && ply <= plies
                && (ply % 2 == 1) == (game.ownerColor() == CatalogGame.Color.WHITE);
    }
}
