package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.function.Function;

import com.chesstweek.puzzles.api.PuzzleTraining.Performance;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;

/**
 * Account attempts, Training List state, and Practice Sessions for one kind of Puzzle. Normal and
 * Own Puzzles apply the same rules to separate tables, so each kind builds one instance over its
 * own {@link Tables}. Every write that reads state first runs in one transaction.
 */
public interface PerformanceState {

    Optional<Performance> performance(String accountId, long puzzleId);

    /** Abandons the account's other active attempts and starts a fresh one. */
    long startAttempt(
            String accountId,
            long puzzleId,
            String entry,
            TrainingList listBefore,
            long fastLimitMillis,
            long nowMillis);

    Optional<AttemptRow> attempt(String accountId, long attemptId);

    /** Abandons the account's active attempts on one Puzzle. */
    void abandonActive(String accountId, long puzzleId, long nowMillis);

    /**
     * Records solving progress on an active attempt that is still at its expected ply and Wrong
     * Move count, and stores any list movement the attempt has already decided (computed from the
     * account's current state inside the same transaction). Returns false, changing nothing, when
     * another request already moved, counted, or finished it.
     */
    boolean progress(
            AttemptRow attempt,
            int nextPly,
            int wrongMoves,
            boolean hintUsed,
            Function<Optional<Performance>, Optional<Performance>> immediate,
            long nowMillis);

    /**
     * Completes an active attempt that has not moved on and stores the account's new list state,
     * computed from its current state inside the same transaction. A {@code practice} attempt
     * records the unchanged state and never writes it. Returns empty, changing nothing, when
     * another request already moved, counted, or finished the attempt.
     */
    Optional<Performance> complete(
            AttemptRow attempt,
            Completed completed,
            boolean practice,
            Function<Optional<Performance>, Performance> rules,
            long nowMillis);

    /** The number of the account's Puzzles in each Training List; lists with none are absent. */
    Map<TrainingList, Integer> listCounts(String accountId);

    int count(String accountId, TrainingList list);

    /** The account's Puzzles currently in one list. */
    List<Long> puzzlesInList(String accountId, TrainingList list);

    /**
     * Replaces the account's previous session with a new one over {@code puzzles}, shuffled.
     * {@code group} is the session's Mastered category, or null for a whole list. When the previous
     * session covered the same list and group, the new order does not start with the Puzzle
     * presented last, so consecutive rounds never show one Puzzle twice in a row. Empty when
     * {@code puzzles} is empty.
     */
    Optional<SessionRow> startSession(
            String accountId,
            TrainingList list,
            Object group,
            List<Long> puzzles,
            Random random,
            long nowMillis);

    Optional<SessionRow> session(String accountId, long sessionId);

    /**
     * Marks and returns the session's next unpresented Puzzle that is still in the session's list.
     * A Puzzle that has left the list since the session started is removed from the session, so
     * the session's size shrinks instead of its progress jumping. Empty when every Puzzle has been
     * presented.
     */
    Optional<SessionItem> presentNext(String accountId, SessionRow session, long nowMillis);

    static String databaseValue(Enum<?> value) {
        return value == null ? null : value.name().toLowerCase(Locale.ROOT);
    }

    /**
     * The tables of one Puzzle kind. Names are compile-time constants of the owning store, never
     * input. {@code sessionGroup} is the session column that selects a Mastered category.
     * {@code listed} is an SQL condition, or empty, that a performance row must also meet to count
     * in a Training List.
     */
    record Tables(
            String attempt, String performance, String session, String sessionItem,
            String sessionGroup, String listed) {}

    enum Status {
        ACTIVE,
        COMPLETED,
        ABANDONED
    }

    /** {@code entry} is the stored entry-point value, such as {@code random} or {@code new}. */
    record AttemptRow(
            long id,
            String accountId,
            long puzzleId,
            String entry,
            Status status,
            TrainingList listBefore,
            int nextPly,
            int wrongMoves,
            boolean hintUsed,
            long fastLimitMillis,
            long startedAtMillis) {}

    /** The final state of one completed attempt. */
    record Completed(
            int finalPly,
            int wrongMoves,
            boolean hintUsed,
            boolean revealed,
            long elapsedMillis) {}

    /** A session's list and its number of Puzzles. */
    record SessionRow(long id, TrainingList list, int total) {}

    /**
     * The next Puzzle a session presents. {@code position} counts the Puzzles presented so far,
     * including this one; {@code total} is that count plus the unpresented Puzzles still in the
     * session's list.
     */
    record SessionItem(long puzzleId, int position, int total) {}
}
