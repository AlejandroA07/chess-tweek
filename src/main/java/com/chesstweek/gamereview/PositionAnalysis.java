package com.chesstweek.gamereview;

import java.util.List;
import java.util.Objects;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Stockfish's best line from one position, searched once with the benchmarked profile's deep or
 * quick node budget. It shares the single engine with game analysis, so it answers {@link Status#ENGINE_BUSY}
 * while an analysis runs. Nothing is stored.
 */
public interface PositionAnalysis {

    /** The most moves of the best line that are returned. */
    int MAX_LINE_MOVES = 6;

    /** The best line at the deep node budget. */
    default Result bestLine(ExplorerPosition position) {
        return bestLine(position, MoveJudge.Depth.DEEP);
    }

    /** The best line at the node budget of {@code depth}. */
    Result bestLine(ExplorerPosition position, MoveJudge.Depth depth);

    enum Status {
        READY,
        /** No benchmark has been run yet, so there is no node budget. */
        NO_PROFILE,
        /** The installed Stockfish is not the benchmarked one. */
        PROFILE_OUTDATED,
        /** Another engine operation, such as a game analysis, is running. */
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        /** The search gave no usable line, or the position has no legal move. */
        FAILED
    }

    /**
     * {@code moves} is Stockfish's best line in UCI, at most {@link #MAX_LINE_MOVES}. The score is
     * from White's side: {@code centipawns} or {@code mate} (positive when White mates), never both.
     */
    record Result(Status status, List<String> moves, Integer centipawns, Integer mate) {

        public Result {
            Objects.requireNonNull(status);
            moves = List.copyOf(moves);
            if ((status == Status.READY) == moves.isEmpty()) {
                throw new IllegalArgumentException("Only a ready result has moves");
            }
            if (status == Status.READY && (centipawns == null) == (mate == null)) {
                throw new IllegalArgumentException("A ready result has exactly one score");
            }
        }

        public static Result failed(Status status) {
            return new Result(status, List.of(), null, null);
        }
    }
}
