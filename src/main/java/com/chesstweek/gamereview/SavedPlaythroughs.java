package com.chesstweek.gamereview;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * Playthroughs with Stockfish that the owner saved to Games (Stage 10 Part 5d, owner decision
 * 2026-12-01). Each is the line that was on the board, kept per account. The moves are JSON
 * validated by the caller; this module stores and returns them unchanged. Saved playthroughs are
 * not catalog games: they are never analyzed again and count in no game statistics.
 */
public interface SavedPlaythroughs {

    /** The most playthroughs one account keeps. */
    int MAX_PER_ACCOUNT = 500;
    /** The most plies one saved line holds. */
    int MAX_PLIES = 400;
    int MAX_TITLE_LENGTH = 120;

    /** Saves a new playthrough; empty when the account already keeps {@value #MAX_PER_ACCOUNT}. */
    Optional<Long> save(String accountId, Draft draft);

    /** Replaces a saved playthrough's line; false when the account has no such playthrough. */
    boolean replace(String accountId, long id, Draft draft);

    /** The account's playthroughs, the most recently saved first. */
    List<Summary> list(String accountId);

    Optional<Saved> find(String accountId, long id);

    boolean delete(String accountId, long id);

    /** {@code title} may be null; {@code ownerSide} is "white" or "black". */
    record Draft(
            String title,
            String startFen,
            String ownerSide,
            int plies,
            int inaccuracies,
            int mistakes,
            int blunders,
            String movesJson) {

        public Draft {
            Objects.requireNonNull(startFen);
            Objects.requireNonNull(ownerSide);
            Objects.requireNonNull(movesJson);
            if (title != null && (title.isEmpty() || title.length() > MAX_TITLE_LENGTH)) {
                throw new IllegalArgumentException("A title has 1 to 120 characters");
            }
            if (!ownerSide.equals("white") && !ownerSide.equals("black")) {
                throw new IllegalArgumentException("The owner plays White or Black");
            }
            if (plies < 1 || plies > MAX_PLIES || inaccuracies < 0 || mistakes < 0 || blunders < 0
                    || inaccuracies + mistakes + blunders > plies) {
                throw new IllegalArgumentException("Counts out of range");
            }
        }
    }

    record Summary(
            long id,
            String title,
            String startFen,
            String ownerSide,
            int plies,
            int inaccuracies,
            int mistakes,
            int blunders,
            Instant savedAt) {}

    record Saved(Summary summary, String movesJson) {}
}
