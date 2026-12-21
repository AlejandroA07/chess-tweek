package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Locale;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

import com.chesstweek.puzzles.api.PuzzleTraining;

/**
 * The response shapes of a Puzzle attempt. The attempt and completion of a normal Puzzle are
 * served by the Puzzle controller and the guided-course controller, because a guided Exercise is
 * a Puzzle attempt. The move, hint, reveal, session, and Training List shapes are shared with Own
 * Puzzles, which fill them with their own attempt ({@code A}) and completion ({@code C}), so both
 * kinds answer with one contract (platform upgrade Part 5.3).
 */
final class PuzzleAttemptResponses {

    private PuzzleAttemptResponses() {}

    static AttemptResponse attempt(PuzzleTraining.Attempt value) {
        return new AttemptResponse(
                value.attemptId(),
                value.puzzleId(),
                value.externalId(),
                value.positionFen(),
                value.setupMove(),
                value.rating(),
                value.ownerMoves(),
                value.fastSolveLimitMillis(),
                value.currentList() == null ? null : TrainingList.of(value.currentList()));
    }

    static CompletionResponse completion(PuzzleTraining.Completion completion) {
        if (completion == null) {
            return null;
        }
        return new CompletionResponse(
                completion.previousList() == null ? null : TrainingList.of(completion.previousList()),
                TrainingList.of(completion.performance().list()),
                completion.performance().successes(),
                completion.performance().strikes(),
                completion.wrongMoves(),
                completion.hintUsed(),
                completion.elapsedMillis(),
                completion.fastSolveLimitMillis(),
                completion.gameUrl(),
                completion.themes());
    }


    public record AttemptResponse(
            long attemptId,
            long puzzleId,
            String externalId,
            String positionFen,
            String setupMove,
            int rating,
            int ownerMoves,
            long fastSolveLimitMillis,
            @Nullable TrainingList currentList) {}

    public record CompletionResponse(
            @Nullable TrainingList previousList,
            TrainingList list,
            int successes,
            int strikes,
            int wrongMoves,
            boolean hintUsed,
            long elapsedMillis,
            long fastSolveLimitMillis,
            String gameUrl,
            List<String> themes) {}

    public record MoveRequest(String move) {}

    public record ListCountResponse(TrainingList list, int puzzles) {}

    public record RepetitionResponse(List<ListCountResponse> lists) {}

    public record SessionResponse(long sessionId, TrainingList list, int total) {}

    public record SessionAttemptResponse<A>(A attempt, int position, int total) {}

    public record MoveResponse<C>(
            MoveOutcome outcome, @Nullable String opponentReply, int wrongMoves, @Nullable C completion) {}

    public record HintResponse(String fromSquare) {}

    public record RevealResponse<C>(List<String> remainingMoves, C completion) {}

    /** A Training List, written in lower case. */
    public enum TrainingList {
        HARD_TO_SOLVE,
        WRONG_MOVES,
        WORTH_REPEATING,
        RETIRING,
        MASTERED;

        static TrainingList of(PuzzleTraining.TrainingList list) {
            return switch (list) {
                case HARD_TO_SOLVE -> HARD_TO_SOLVE;
                case WRONG_MOVES -> WRONG_MOVES;
                case WORTH_REPEATING -> WORTH_REPEATING;
                case RETIRING -> RETIRING;
                case MASTERED -> MASTERED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** What a legal move did, written in lower case; the other outcomes answer with an error. */
    public enum MoveOutcome {
        CORRECT,
        SOLVED,
        WRONG;

        static MoveOutcome of(PuzzleTraining.MoveOutcome outcome) {
            return switch (outcome) {
                case CORRECT -> CORRECT;
                case SOLVED -> SOLVED;
                case WRONG -> WRONG;
                // The controllers answer these with an error before mapping a move.
                case ILLEGAL, NOT_FOUND, FINISHED ->
                        throw new IllegalArgumentException("Not a legal move's outcome: " + outcome);
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
