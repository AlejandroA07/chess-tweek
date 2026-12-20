package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Locale;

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
                value.currentList() == null ? null : lower(value.currentList()));
    }

    static CompletionResponse completion(PuzzleTraining.Completion completion) {
        if (completion == null) {
            return null;
        }
        return new CompletionResponse(
                completion.previousList() == null ? null : lower(completion.previousList()),
                lower(completion.performance().list()),
                completion.performance().successes(),
                completion.performance().strikes(),
                completion.wrongMoves(),
                completion.hintUsed(),
                completion.elapsedMillis(),
                completion.fastSolveLimitMillis(),
                completion.gameUrl(),
                completion.themes());
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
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
            String currentList) {}

    public record CompletionResponse(
            String previousList,
            String list,
            int successes,
            int strikes,
            int wrongMoves,
            boolean hintUsed,
            long elapsedMillis,
            long fastSolveLimitMillis,
            String gameUrl,
            List<String> themes) {}

    public record MoveRequest(String move) {}

    public record ListCountResponse(String list, int puzzles) {}

    public record RepetitionResponse(List<ListCountResponse> lists) {}

    public record SessionResponse(long sessionId, String list, int total) {}

    public record SessionAttemptResponse<A>(A attempt, int position, int total) {}

    public record MoveResponse<C>(String outcome, String opponentReply, int wrongMoves, C completion) {}

    public record HintResponse(String fromSquare) {}

    public record RevealResponse<C>(List<String> remainingMoves, C completion) {}
}
