package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.chesstweek.training.Repertoires.Color;

/** Stored repertoires and their prepared moves, always scoped to one account. */
public interface RepertoireStore {

    record StoredRepertoire(
            long id,
            String name,
            Color color,
            String startMoves,
            String fixedMoves,
            long coverageTarget,
            Instant updatedAt) {}

    record StoredMove(String positionKey, String uci, String san, String childKey, String childFen, int ordinal) {}

    List<StoredRepertoire> all(String accountId);

    Optional<StoredRepertoire> find(String accountId, long id);

    int count(String accountId);

    boolean nameTaken(String accountId, String name, Long exceptId);

    /** {@code fixedMoves} are the owner's fixed moves in SAN, comma-separated; empty for none. */
    long create(String accountId, String name, Color color, String startMoves, String fixedMoves, long coverageTarget, Instant now);

    void update(String accountId, long id, String name, long coverageTarget, Instant now);

    /** Deletes a repertoire with its moves and its trainer sessions and progress. */
    void delete(String accountId, long id);

    /** Moves of a repertoire the account owns; empty for any other. */
    List<StoredMove> moves(String accountId, long id);

    int moveCount(String accountId, long id);

    /** Adds moves to a repertoire the account owns and marks it changed. */
    void addMoves(String accountId, long id, List<StoredMove> moves, Instant now);

    /** Removes moves (position key and UCI) from a repertoire the account owns. */
    void removeMoves(String accountId, long id, List<StoredMove> moves, Instant now);

    /** Records that the account's starting repertoires were created; false when already recorded. */
    boolean markSeeded(String accountId, Instant now);
}
