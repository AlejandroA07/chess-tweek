package com.chesstweek.training;

import java.util.List;
import java.util.Map;

/**
 * Thinking Practice, Guided Reasoning mode: curated positions practised with the shared four-step
 * routine. The catalog is authored, non-account content; every action is scoped to an authorized
 * account ID.
 *
 * <p>The reference answer of a prediction or full-routine position stays on the server until the
 * account commits a response to it. Practice records are separate from guided-course progress and
 * from both Puzzle Training Lists: nothing here starts, classifies, or moves a Puzzle.
 */
public interface ThinkingPractice {

    String CONTENT_KEY = "thinking-practice";
    int MAX_ANSWER_LENGTH = 1000;

    Catalog catalog();

    Progress progress(String accountId);

    /** Records that the account read a worked example. */
    ExampleOutcome viewExample(String accountId, String positionKey);

    /** Starts an attempt on a prediction or full-routine position, abandoning any open one. */
    StartResult start(String accountId, String positionKey, HelpLevel helpLevel);

    /** Commits the whole response once; the reference answer is returned only now. */
    CommitResult commit(String accountId, long attemptId, Response response);

    /** The reference of a worked example, or of a position the account already committed. */
    ReferenceResult reference(String accountId, String positionKey);

    /** The player's own comparison with the reference; separate from the checked move result. */
    AssessmentOutcome assess(String accountId, long attemptId, Map<Step, SelfAssessment> assessments);

    record Catalog(
            String key,
            int version,
            String title,
            String attribution,
            List<RoutineStep> routine,
            List<Theme> themes,
            List<Position> positions) {}

    record RoutineStep(Step step, String title, String cue, List<String> questions) {}

    enum Step {
        READ,
        CHOOSE,
        TEST,
        VERIFY
    }

    record Theme(String key, String title, String description) {}

    enum Stage {
        WORKED_EXAMPLE,
        PREDICTION,
        FULL_ROUTINE
    }

    enum Orientation {
        WHITE,
        BLACK
    }

    /**
     * A position as the catalog shows it. {@code givenSteps} holds the reasoning shown before a
     * response: all four steps of a worked example, the Read step of a prediction, and nothing for
     * a full routine. {@code workedReference} is set only for a worked example.
     */
    record Position(
            String key,
            String themeKey,
            Stage stage,
            Source source,
            String previousFen,
            String lastMove,
            String lastMoveSan,
            String fen,
            Orientation orientation,
            Map<Step, String> givenSteps,
            Reference workedReference) {}

    /** Provenance: a Lichess database game, and the Lichess puzzle when the position is one. */
    record Source(String kind, String gameId, String puzzleId, int ply) {}

    /** Moves are UCI; each {@code ...San} list names the same moves in standard notation. */
    record Reference(
            List<String> acceptedMoves,
            List<String> acceptedMovesSan,
            List<String> referenceLine,
            List<String> referenceLineSan,
            Map<Step, String> steps,
            String summary) {}

    enum HelpLevel {
        FULL,
        CUES,
        NONE
    }

    /** One step's answer: free text, or an explicit Not sure (text then optional). */
    record Answer(String text, boolean notSure) {}

    /** The committed response; {@code move} is null exactly when {@code moveNotSure}. */
    record Response(Map<Step, Answer> answers, String move, boolean moveNotSure) {}

    /** Whether the committed move is one of the position's validated board answers. */
    enum MoveResult {
        CHECKED_ANSWER,
        NOT_CHECKED,
        NOT_SURE
    }

    /**
     * Assisted: a prediction, or any response given after this account already saw the
     * position's reference. Independent: a full routine answered before seeing it.
     */
    enum ExerciseKind {
        ASSISTED,
        INDEPENDENT
    }

    enum ExampleOutcome {
        RECORDED,
        NOT_FOUND,
        NOT_AN_EXAMPLE
    }

    record StartResult(StartOutcome outcome, long attemptId) {}

    enum StartOutcome {
        STARTED,
        NOT_FOUND,
        /** A worked example has no response to give. */
        WORKED_EXAMPLE
    }

    record CommitResult(CommitOutcome outcome, Committed committed) {}

    enum CommitOutcome {
        COMMITTED,
        /** Not this account's attempt. */
        NOT_FOUND,
        /** Already committed, replaced by a newer attempt, or from older content. */
        FINISHED,
        ILLEGAL_MOVE,
        /** The answers do not fit the position's stage or the length limits. */
        INVALID
    }

    /** {@code move} and {@code moveSan} are null when the move was Not sure. */
    record Committed(
            long attemptId,
            String positionKey,
            String move,
            String moveSan,
            MoveResult moveResult,
            ExerciseKind kind,
            boolean referenceSeenBefore,
            Reference reference) {}

    record ReferenceResult(ReferenceOutcome outcome, Reference reference) {}

    enum ReferenceOutcome {
        SHOWN,
        /** Commit a response before seeing the reference. */
        WITHHELD,
        NOT_FOUND
    }

    enum SelfAssessment {
        MATCHED,
        PARTLY,
        MISSED
    }

    enum AssessmentOutcome {
        SAVED,
        NOT_FOUND,
        NOT_COMMITTED,
        /** A step the response did not answer, or no assessment at all. */
        INVALID
    }

    record Progress(int contentVersion, Map<String, PositionProgress> positions) {}

    /**
     * Practice counts, never a score. {@code lastMoveResult} and {@code lastKind} are null when
     * nothing was committed yet.
     */
    record PositionProgress(
            int exampleViews,
            int committed,
            int independentCheckedAnswers,
            MoveResult lastMoveResult,
            ExerciseKind lastKind) {}
}
