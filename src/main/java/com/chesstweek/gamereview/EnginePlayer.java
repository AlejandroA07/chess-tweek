package com.chesstweek.gamereview;

import java.util.Objects;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Stockfish playing one move at a target rating, with its limited-strength mode, for training
 * games against the owner (Stage 10B Guided Game). It shares the single engine with game analysis,
 * so it answers {@link Status#ENGINE_BUSY} while another engine operation runs. Nothing is stored.
 */
public interface EnginePlayer {

    /** The rating range of Stockfish's limited-strength mode. */
    int MIN_RATING = 1320;
    int MAX_RATING = 3190;
    int DEFAULT_RATING = 1500;

    /**
     * Stockfish's move in {@code position} at {@code rating}, which must be within
     * {@link #MIN_RATING} and {@link #MAX_RATING}; the position must have a legal move.
     */
    Result move(ExplorerPosition position, int rating);

    enum Status {
        READY,
        /** No benchmark has been run yet, so there is no node budget. */
        NO_PROFILE,
        /** The installed Stockfish is not the benchmarked one. */
        PROFILE_OUTDATED,
        /** Another engine operation, such as a game analysis, is running. */
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        /** The search gave no usable move. */
        FAILED
    }

    /** {@code move} is UCI and present exactly when the status is {@link Status#READY}. */
    record Result(Status status, String move) {

        public Result {
            Objects.requireNonNull(status);
            if ((status == Status.READY) == (move == null)) {
                throw new IllegalArgumentException("Only a ready result has a move");
            }
        }

        public static Result failed(Status status) {
            return new Result(status, null);
        }
    }
}
