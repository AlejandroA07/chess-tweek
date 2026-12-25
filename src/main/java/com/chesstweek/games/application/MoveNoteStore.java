package com.chesstweek.games.application;

import java.util.List;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.MoveNotes.Note;

/** Stored move notes. Every call is scoped to one account. */
public interface MoveNoteStore {

    List<Note> notes(String accountId, GameRef game);

    /** Replaces the note of one move, with its causes, in one transaction. */
    void replace(String accountId, GameRef game, Note note, long nowMillis);

    void remove(String accountId, GameRef game, int ply);
}
