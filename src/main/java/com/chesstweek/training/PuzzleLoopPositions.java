package com.chesstweek.training;

import java.time.Instant;
import java.util.List;

/**
 * Positions from the owner's analyzed games for the Puzzle Loop, stored apart from Own Puzzles and
 * the Lichess Puzzle Library. The game-review side decides which moves qualify; this module only
 * validates and keeps them, each with its source game, ply, and analysis version as plain scoped
 * values.
 */
public interface PuzzleLoopPositions {

    /** The most moves kept of an accepted-move list or a reference line. */
    int MAX_LINE_MOVES = 8;

    /**
     * Stores every position whose source game move is not stored for the account yet and returns
     * how many were new, so repeating a call never creates a duplicate. A position whose moves do
     * not replay, whose reference line does not start with an accepted move, or with an invalid
     * field is skipped on its own.
     *
     * @throws IllegalArgumentException when the account or the list is invalid
     */
    int collect(String accountId, List<NewGamePosition> positions);

    /** The selection-rules version the stored positions were last collected with, or 0 when never. */
    int rulesVersion();

    /**
     * Records that every analyzed game was collected with rules {@code version}.
     *
     * @throws IllegalArgumentException when the version is not positive
     */
    void recordRulesVersion(int version);

    /** The kind of a game position; each is the Puzzle Loop source of the same name. */
    enum Kind {
        /** An owner inaccuracy, mistake, or blunder, the moves Own Puzzles come from. */
        OWN_PUZZLE(PuzzleLoop.Source.OWN_PUZZLE),
        /** An owner move with no error, tactic, or mate event. */
        ORDINARY(PuzzleLoop.Source.ORDINARY);

        private final PuzzleLoop.Source source;

        Kind(PuzzleLoop.Source source) {
            this.source = source;
        }

        public PuzzleLoop.Source source() {
            return source;
        }
    }

    /**
     * One owner move. The opponent's {@code previousMoveUci} leads from {@code previousFen} to
     * {@code positionFen}, the position the owner's move was played from. {@code acceptedMoves} are
     * the moves checked as good answers there; {@code referenceLine} is the engine's best line from
     * it, starting with an accepted move.
     */
    record NewGamePosition(
            String gameSource,
            String gameId,
            int sourcePly,
            long analysisVersionId,
            Kind kind,
            String label,
            String phase,
            String openingName,
            String previousFen,
            String previousMoveUci,
            String positionFen,
            List<String> acceptedMoves,
            List<String> referenceLine,
            Instant gamePlayedAt) {

        public NewGamePosition {
            acceptedMoves = acceptedMoves == null ? List.of() : List.copyOf(acceptedMoves);
            referenceLine = referenceLine == null ? List.of() : List.copyOf(referenceLine);
        }
    }
}
