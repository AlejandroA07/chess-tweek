package com.chesstweek.openings.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.openings.api.Repertoires.Title;
import com.chesstweek.openings.api.Repertoires;

/** Stored repertoires and their prepared moves, always scoped to one account. */
public interface RepertoireStore {

    record StoredRepertoire(
            long id,
            Title title,
            Color color,
            String startMoves,
            String fixedMoves,
            long coverageTarget,
            Instant updatedAt) {

        public String label() {
            return Repertoires.label(title.name(), title.subname());
        }
    }

    record StoredMove(String positionKey, String uci, String san, String childKey, String childFen, int ordinal) {}

    List<StoredRepertoire> all(String accountId);

    Optional<StoredRepertoire> find(String accountId, long id);

    int count(String accountId);

    boolean nameTaken(String accountId, String name, String subname, Long exceptId);

    /** {@code fixedMoves} are the owner's fixed moves in SAN, comma-separated; empty for none. */
    long create(
            String accountId, Title title, Color color, String startMoves, String fixedMoves, long coverageTarget,
            List<StoredMove> moves, Instant now);

    void update(String accountId, long id, Title title, long coverageTarget, Instant now);

    /** Marks a repertoire changed; false when the account has no such repertoire. */
    boolean touch(String accountId, long id, Instant now);

    /** Deletes a repertoire with its moves and its trainer sessions and progress. */
    void delete(String accountId, long id);

    /** Moves of a repertoire the account owns; empty for any other. */
    List<StoredMove> moves(String accountId, long id);

    int moveCount(String accountId, long id);

    /** Adds moves to a repertoire the account owns and marks it changed. */
    void addMoves(String accountId, long id, List<StoredMove> moves, Instant now);

    /** Removes moves (position key and UCI), and the training progress at their positions, from a repertoire the account owns. */
    void removeMoves(String accountId, long id, List<StoredMove> moves, Instant now);
}
