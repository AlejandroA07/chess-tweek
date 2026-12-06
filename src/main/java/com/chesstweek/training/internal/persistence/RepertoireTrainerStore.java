package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Repertoire trainer sessions and spaced-repetition progress, always scoped to one account through
 * the repertoire they belong to.
 */
public interface RepertoireTrainerStore {

    /** A session. {@code line} is the moves (UCI) from the repertoire's start to the shown position. */
    record StoredSession(
            long id,
            long repertoireId,
            String stage,
            List<String> line,
            String expectedUci,
            String betterUci,
            int answered,
            int rightFirst,
            int newPositions) {

        public StoredSession {
            line = List.copyOf(line);
        }

        public StoredSession with(String stage, List<String> line, String expectedUci, String betterUci) {
            return new StoredSession(id, repertoireId, stage, line, expectedUci, betterUci, answered, rightFirst, newPositions);
        }

        public StoredSession counted(int answered, int rightFirst, int newPositions) {
            return new StoredSession(id, repertoireId, stage, line, expectedUci, betterUci, answered, rightFirst, newPositions);
        }
    }

    /** A position's progress; {@code lastRightDay} is days since 1970-01-01 UTC, or null. */
    record Progress(
            String positionKey,
            List<String> line,
            int streak,
            Long lastRightDay,
            Instant dueAt,
            int rightTotal,
            int wrongTotal) {

        public Progress {
            line = List.copyOf(line);
        }
    }

    /** A position to bring back, and the moves from the repertoire's start to it. */
    record Return(String positionKey, List<String> line) {

        public Return {
            line = List.copyOf(line);
        }
    }

    /** Creates a session on a repertoire the account owns. */
    long createSession(String accountId, long repertoireId, Instant now);

    Optional<StoredSession> session(String accountId, long sessionId);

    void updateSession(String accountId, StoredSession session, Instant now);

    /** Brings a position back in the session once {@code afterAnswers} answers were given. */
    void addRetry(String accountId, long sessionId, Return position, int afterAnswers);

    /** The first retry whose turn came, removed from the session. */
    Optional<Return> takeRetry(String accountId, long sessionId, int answered);

    void addAnswer(String accountId, long sessionId, int ordinal, String positionKey, boolean rightFirst);

    /** The positions already answered in the session; with {@code rightOnly}, those answered right first. */
    Set<String> answeredPositions(String accountId, long sessionId, boolean rightOnly);

    Optional<Progress> progress(String accountId, long repertoireId, String positionKey);

    void saveProgress(String accountId, long repertoireId, Progress progress);

    /** Positions due at {@code now}, earliest first, leaving out {@code except}. */
    List<Return> due(String accountId, long repertoireId, Instant now, Set<String> except, int limit);

    /** Positions with a streak of at least {@code streak}. */
    int countLearned(String accountId, long repertoireId, int streak);

    /** Every position with progress. */
    int countKnown(String accountId, long repertoireId);

    /** The positions answered wrong most, then right least. */
    List<Progress> weakest(String accountId, long repertoireId, int limit);

    /** Forgets a position's progress, so it starts again. */
    void resetProgress(String accountId, long repertoireId, String positionKey);
}
