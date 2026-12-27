package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import com.chesstweek.puzzles.api.OwnPuzzleTraining.ChangeOutcome;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;

/**
 * Own Puzzle training state: New, Discarded, and the Own Puzzle rows the trainer reads, plus the
 * shared attempt, list, and session state over Own Puzzle tables. Every query is scoped to the
 * account that owns the puzzles.
 */
public interface OwnPuzzleTrainingStore {

    /** Attempts, Training List state, and Practice Sessions of Own Puzzles. */
    PerformanceState state();

    /** Runs {@code work} in one transaction; nested state writes join it. */
    <T> T inTransaction(Supplier<T> work);

    /** Runs {@code work}, which only reads, on one unchanging view of the data. */
    <T> T reading(Supplier<T> work);

    Optional<PuzzleRow> puzzle(String accountId, long id);

    boolean isNew(String accountId, long id);

    /** The newest New Own Puzzle from {@code site} (or every site when null). */
    Optional<Long> newestNew(String accountId, String site);

    /**
     * The New Own Puzzle at {@code index} (newest first) from {@code site} (or every site when
     * null); empty when there are not that many.
     */
    Optional<Long> newAt(String accountId, String site, int index);

    int countNew(String accountId);

    /** New Own Puzzles from {@code site}, or from every site when null. */
    int countNew(String accountId, String site);

    int countDiscarded(String accountId);

    /** One page of New Own Puzzles from {@code site} (or every site when null), newest first. */
    List<PuzzleRow> newPage(String accountId, String site, int offset, int limit);

    List<PuzzleRow> discardedPage(String accountId, int offset, int limit);

    /** Every Own Puzzle of the account that is not discarded. */
    List<PuzzleRow> kept(String accountId);

    int countInList(String accountId, TrainingList list);

    /** One page of the account's Own Puzzles in one Training List, newest source game first. */
    List<PuzzleRow> inListPage(String accountId, TrainingList list, int offset, int limit);

    /** The account's Own Puzzles currently in one Training List. */
    List<PuzzleRow> inList(String accountId, TrainingList list);

    /**
     * Discards an unclassified Own Puzzle and abandons any attempt in progress on it, in one
     * transaction, so the attempt can never classify it. Discarding twice changes nothing.
     */
    ChangeOutcome discard(String accountId, long id, long nowMillis);

    /** Returns a discarded Own Puzzle to New; a discarded puzzle never has list state. */
    ChangeOutcome restore(String accountId, long id);

    /** One stored Own Puzzle; {@code tactics} are {@code theme/kind} values. */
    record PuzzleRow(
            long id,
            String positionFen,
            String previousMoveUci,
            List<String> solution,
            String label,
            String phase,
            String openingName,
            String gameSource,
            String gameId,
            int sourcePly,
            long gamePlayedAtMillis,
            List<String> tactics) {}
}
