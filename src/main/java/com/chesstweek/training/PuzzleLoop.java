package com.chesstweek.training;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.chesstweek.training.ThinkingPractice.AssessmentOutcome;
import com.chesstweek.training.ThinkingPractice.ExerciseKind;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.MoveResult;
import com.chesstweek.training.ThinkingPractice.Orientation;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.SelfAssessment;
import com.chesstweek.training.ThinkingPractice.Step;

/**
 * Thinking Practice, Puzzle Loop: the shared four-step routine applied again and again to
 * positions from three sources, mixed so that not every position announces a tactic. Own Puzzle
 * positions and ordinary positions come from the owner's analyzed games; library Puzzles are drawn
 * from a rating range the player sets. Every action is scoped to an authorized account ID.
 *
 * <p>Before a decision is committed nothing reveals its answer: the source, themes, rating, error
 * label, and engine line stay on the server. Each decision's checked moves and line are returned
 * only by its commit, and the source only when the last decision is committed. Practice records
 * are separate from both Puzzle Training Lists, guided-course progress, and Guided Reasoning:
 * nothing here starts, classifies, or moves a Puzzle or an Own Puzzle.
 */
public interface PuzzleLoop {

    int DEFAULT_MIN_RATING = 1400;
    int DEFAULT_MAX_RATING = 1799;
    int LOWEST_RATING = 400;
    int HIGHEST_RATING = 3300;
    /** The narrowest range: {@code max - min} is at least this. */
    int MIN_RATING_SPAN = 99;

    /** The pools available to the account, and its practice counts. */
    Overview overview(String accountId);

    /**
     * Starts a new exercise from a source with positions, abandoning any open one. The position of
     * the account's latest exercise is served again only when no other position is available.
     */
    NextResult next(String accountId, RatingRange range);

    /** The account's open exercise at its next decision, to continue after leaving the page. */
    Optional<Exercise> current(String accountId);

    /**
     * Commits the response to decision {@code decisionIndex} once; the decision's checked moves and
     * line are returned only now. A decision that is not the exercise's next one is refused.
     */
    CommitResult commit(
            String accountId, long exerciseId, int decisionIndex, HelpLevel helpLevel, Response response);

    /** Starts the same position again as a new, assisted exercise. */
    NextResult tryAgain(String accountId, long exerciseId);

    /**
     * The player's own comparison of a committed decision's answers with the reference line. It
     * is kept apart from, and never changes, the checked move result.
     */
    AssessmentOutcome assess(
            String accountId, long exerciseId, int decisionIndex, Map<Step, SelfAssessment> assessments);

    /** A Puzzle rating range; only library Puzzles use it. */
    record RatingRange(int min, int max) {

        public RatingRange {
            if (!valid(min, max)) {
                throw new IllegalArgumentException("Rating range is invalid");
            }
        }

        public static boolean valid(int min, int max) {
            return min >= LOWEST_RATING && max <= HIGHEST_RATING && max - min >= MIN_RATING_SPAN;
        }

        public static RatingRange standard() {
            return new RatingRange(DEFAULT_MIN_RATING, DEFAULT_MAX_RATING);
        }
    }

    enum Source {
        /** An owner inaccuracy, mistake, or blunder from an analyzed game, as Own Puzzles are. */
        OWN_PUZZLE,
        /** An owner move from an analyzed game with no error, tactic, or mate event. */
        ORDINARY,
        /** A Lichess Puzzle from the library, within the rating range. */
        LIBRARY
    }

    /**
     * {@code ownPuzzlePositions} excludes discarded Own Puzzles. {@code openExerciseId} is null
     * when no exercise is open.
     */
    record Overview(
            int ownPuzzlePositions,
            int ordinaryPositions,
            boolean libraryAvailable,
            Counts counts,
            Long openExerciseId) {}

    /** Practice counts, never a score. */
    record Counts(int finishedExercises, int committedDecisions, int independentCheckedAnswers, int notSure) {}

    /**
     * One decision to answer. The opponent's last move leads from {@code previousFen} to
     * {@code fen}, with the player to move. Nothing here hints at the source or the answer.
     */
    record Exercise(
            long exerciseId,
            int decisionIndex,
            String previousFen,
            String lastMove,
            String lastMoveSan,
            String fen,
            Orientation orientation,
            ExerciseKind kind,
            boolean tryAgain,
            RatingRange range) {}

    record NextResult(NextOutcome outcome, Exercise exercise) {}

    enum NextOutcome {
        STARTED,
        /** No source has a position: no analyzed game and no Puzzle in the range. */
        NO_POSITION,
        /** Try again on an exercise that is not this account's, or whose position is gone. */
        NOT_FOUND
    }

    record CommitResult(CommitOutcome outcome, Feedback feedback) {}

    enum CommitOutcome {
        COMMITTED,
        /** Not this account's exercise. */
        NOT_FOUND,
        /** Finished, abandoned, or not at this decision (a stale or repeated request). */
        FINISHED,
        ILLEGAL_MOVE,
        /** The answers or help level are missing, misshapen, or too long. */
        INVALID
    }

    /**
     * The feedback for one committed decision. Moves are UCI; each {@code ...San} list names the
     * same moves in standard notation. {@code move} and {@code moveSan} are null when the move was
     * Not sure. {@code next} is the following decision, after the reference move and the
     * opponent's reply, or null when this was the last; {@code source} is set only then.
     */
    record Feedback(
            long exerciseId,
            int decisionIndex,
            String move,
            String moveSan,
            MoveResult moveResult,
            ExerciseKind kind,
            List<String> acceptedMoves,
            List<String> acceptedMovesSan,
            List<String> referenceLine,
            List<String> referenceLineSan,
            Exercise next,
            SourceReveal source) {}

    /**
     * Where a finished exercise came from. Game fields are set for {@code OWN_PUZZLE} and
     * {@code ORDINARY}; Puzzle fields for {@code LIBRARY}. {@code label} is the owner's game move's
     * label: {@code none}, {@code inaccuracy}, {@code mistake}, or {@code blunder}.
     */
    record SourceReveal(
            Source source,
            String gameSource,
            String gameId,
            Integer ply,
            String label,
            String phase,
            String openingName,
            String puzzleId,
            Integer rating,
            List<String> themes,
            String gameUrl) {}
}
