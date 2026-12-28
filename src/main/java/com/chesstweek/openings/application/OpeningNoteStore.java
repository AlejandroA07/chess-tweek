package com.chesstweek.openings.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** The owner's opening notes, keyed by account and explorer position key. */
public interface OpeningNoteStore {

    Optional<StoredNote> find(String accountId, String positionKey);

    /** The account's notes, the last changed first. */
    List<StoredNote> all(String accountId);

    void put(String accountId, String positionKey, String fen, String text, Instant updatedAt);

    void delete(String accountId, String positionKey);

    record StoredNote(String positionKey, String fen, String text, Instant updatedAt) {}
}
