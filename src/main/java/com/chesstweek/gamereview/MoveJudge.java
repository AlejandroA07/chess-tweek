package com.chesstweek.gamereview;

import java.util.List;
import java.util.Objects;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Judges one move of a playthrough (Stage 10 Part 5) with the Game Review rules: Stockfish searches
 * the position before the move and the position after it with the benchmarked profile, and the
 * move gets the same label a game analysis would give it from those two searches. It shares the
 * single engine with game analysis, so it answers {@link Status#ENGINE_BUSY} while one runs.
 * Nothing is stored.
 */
public interface MoveJudge {

    /** The most moves of each returned engine line. */
    int MAX_LINE_MOVES = 8;

    /** A certain win in expected-score units; a draw is half of it. */
    int EXPECTED_SCORE_MAX = 2_000;

    /**
     * Judges {@code uci}, which must be a legal move in {@code before}, in the standard castling
     * form ({@code e1g1}). {@code previous} is the opponent's move into {@code before}, used by
     * the tactic rules that look one move back; it may be null.
     */
    Result judge(ExplorerPosition before, String uci, Depth depth, Previous previous);

    /** Judges a move without the opponent's move before it. */
    default Result judge(ExplorerPosition before, String uci, Depth depth) {
        return judge(before, uci, depth, null);
    }

    /** The opponent's move {@code uci} from {@code before}, which must reach the judged position. */
    record Previous(ExplorerPosition before, String uci) {

        public Previous {
            Objects.requireNonNull(before);
            Objects.requireNonNull(uci);
        }
    }

    /**
     * How long each search runs (owner decision, 2026-12-01). {@link #QUICK} is the default, about
     * three quarters of a second per search with the quick node budget. {@link #DEEP} uses the
     * deep node budget, about three seconds per search, the same searches the Game Review's deep
     * pass judges a move with.
     */
    enum Depth {
        QUICK,
        DEEP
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
        /** A search gave no usable evaluation. */
        FAILED
    }

    enum Label {
        NONE,
        INACCURACY,
        MISTAKE,
        BLUNDER
    }

    enum MateEvent {
        NONE,
        MISSED_MATE,
        ALLOWED_MATE
    }

    /** Whether the move ended the game on the board. */
    enum Ending {
        NONE,
        CHECKMATE,
        STALEMATE
    }

    /**
     * A score from White's side: {@code centipawns} or {@code mate} (positive when White mates),
     * never both.
     */
    record Score(Integer centipawns, Integer mate) {

        public Score {
            if ((centipawns == null) == (mate == null)) {
                throw new IllegalArgumentException("A score is centipawns or mate");
            }
        }
    }

    /**
     * A ready judgement. {@code bestLine} is Stockfish's line from the position before the move,
     * starting with the better move; {@code answerLine} is its line after the played move,
     * starting with its answer to it, and is empty when the move ended the game. Lines are UCI,
     * at most {@link #MAX_LINE_MOVES} moves. {@code lossPercentagePoints} is the drop in expected
     * score for the mover. {@code whiteExpectedBefore} and {@code whiteExpectedAfter} are White's
     * expected score from Stockfish's win, draw, and loss chances, from 0 (White loses) to
     * {@value #EXPECTED_SCORE_MAX} (White wins), as the Game Review's evaluation bar uses it; a move
     * that ended the game scores its result. {@code scoreAfter} is null when the move ended the game.
     * {@code review} is the Game Review's finding for the move, built from the same two searches:
     * its lines with SAN, proven tactic labels, positional observations, and only-move signal, so
     * the coach card can explain it (Part 5c).
     */
    record Judgement(
            boolean playedBest,
            Label label,
            MateEvent mateEvent,
            double lossPercentagePoints,
            int whiteExpectedBefore,
            int whiteExpectedAfter,
            Score scoreBefore,
            List<String> bestLine,
            Score scoreAfter,
            List<String> answerLine,
            Ending ending,
            GameReviews.JudgedMove review) {

        public Judgement {
            Objects.requireNonNull(review);
            Objects.requireNonNull(label);
            Objects.requireNonNull(mateEvent);
            Objects.requireNonNull(scoreBefore);
            Objects.requireNonNull(ending);
            bestLine = List.copyOf(bestLine);
            answerLine = List.copyOf(answerLine);
            if (whiteExpectedBefore < 0 || whiteExpectedBefore > EXPECTED_SCORE_MAX
                    || whiteExpectedAfter < 0 || whiteExpectedAfter > EXPECTED_SCORE_MAX) {
                throw new IllegalArgumentException("Expected scores are from 0 to 2000");
            }
            if (bestLine.isEmpty()) {
                throw new IllegalArgumentException("A judgement has Stockfish's best line");
            }
            if ((ending == Ending.NONE) != (scoreAfter != null) || (ending == Ending.NONE) == answerLine.isEmpty()) {
                throw new IllegalArgumentException("Only an unfinished game has a score and an answer after the move");
            }
        }
    }

    /** {@code judgement} is present only when the status is {@link Status#READY}. */
    record Result(Status status, Judgement judgement) {

        public Result {
            Objects.requireNonNull(status);
            if ((status == Status.READY) != (judgement != null)) {
                throw new IllegalArgumentException("Only a ready result has a judgement");
            }
        }

        public static Result failed(Status status) {
            return new Result(status, null);
        }
    }
}
