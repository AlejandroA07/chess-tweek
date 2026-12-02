package com.chesstweek.training.internal.persistence;

import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.chesstweek.training.ThinkingPractice;

/** Account-scoped Thinking Practice records. Every read and write names the account. */
public interface ThinkingPracticeStore {

    /** Abandons the account's open attempts on this position, then opens a new one. */
    long startAttempt(
            String accountId,
            int contentVersion,
            String positionKey,
            ThinkingPractice.Stage stage,
            ThinkingPractice.HelpLevel helpLevel,
            long timestamp);

    /** The account's own attempt; empty for an unknown ID or another account's attempt. */
    Optional<AttemptRow> attempt(String accountId, long attemptId);

    /** Whether the account committed any response to this position, which reveals its reference. */
    boolean hasCommitted(String accountId, int contentVersion, String positionKey);

    /**
     * Commits an open attempt with its answers. False when the attempt is no longer open, so a
     * duplicate or stale commit changes nothing.
     */
    boolean commit(String accountId, long attemptId, Commit commit, long timestamp);

    void recordExampleView(String accountId, int contentVersion, String positionKey, long timestamp);

    /** Saves self-assessments on the committed attempt's answered steps. */
    void assess(
            String accountId,
            long attemptId,
            Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments);

    Map<String, ThinkingPractice.PositionProgress> progress(String accountId, int contentVersion);

    enum State {
        OPEN,
        COMMITTED,
        ABANDONED
    }

    record AttemptRow(
            long id,
            int contentVersion,
            String positionKey,
            ThinkingPractice.Stage stage,
            State state,
            Set<ThinkingPractice.Step> answeredSteps) {}

    record Commit(
            Map<ThinkingPractice.Step, ThinkingPractice.Answer> answers,
            String move,
            ThinkingPractice.MoveResult moveResult,
            ThinkingPractice.ExerciseKind kind,
            boolean referenceSeenBefore) {}
}
