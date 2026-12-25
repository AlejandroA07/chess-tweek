package com.chesstweek.games.api;

import java.util.Objects;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Stockfish playing one move at a target rating, for games against the owner: Practice positions
 * and Play a game (docs/specs/bot-games.md, decisions 7 and 8). It shares the single engine with game analysis,
 * so it answers {@link Status#ENGINE_BUSY} while another engine operation runs. Nothing is stored.
 */
public interface EnginePlayer {

    /** Ratings go in steps from {@link #MIN_RATING}; the step after 3150 is {@link #FULL_STRENGTH}. */
    int MIN_RATING = 400;
    int RATING_STEP = 50;
    /** No limit on Stockfish's strength, kept as the rating above the highest limited one. */
    int FULL_STRENGTH = 3200;
    /** Below this, Stockfish has no rating of its own, so the strength is an estimate. */
    int LOWEST_MEASURED_RATING = 1350;
    int DEFAULT_RATING = 1500;

    /**
     * Stockfish's move in {@code position} at {@code rating}, which must be within
     * {@link #MIN_RATING} and {@link #FULL_STRENGTH}; the position must have a legal move.
     */
    Result move(ExplorerPosition position, int rating);

    /** Whether an owner can choose this rating: a step from the lowest to full strength. */
    static boolean isStep(int rating) {
        return rating >= MIN_RATING && rating <= FULL_STRENGTH && rating % RATING_STEP == 0;
    }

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
