package com.chesstweek.openings.api;

import java.util.List;
import java.util.Objects;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * The repertoire trainer (Stage 12, owner decisions 2026-12-06). It drills a repertoire and fills
 * it as it goes: where the owner is to move and nothing is saved, it saves the repertoire's fixed
 * move when one applies and is legal, otherwise Stockfish's best move; where the opponent is to
 * move, it plays one of the {@value #OPPONENT_REPLIES} most played replies in Lichess Rapid games
 * rated 1600–1999 that reach the coverage target, weighted by how often each is played, and saves
 * it. A line ends once its position is played in fewer games than the target.
 *
 * <p>Each answer is checked against the saved move. A right first answer adds to the position's
 * streak, at most once a day; {@value #LEARNED_STREAK} in a row make it learned. A wrong answer
 * shows the right move and both evaluations, asks the owner to play the right move, sets the
 * streak back to zero, and brings the position back later in the session and the next day.
 * A session starts with the positions due again, then plays new lines from the start, and ends
 * after {@value #SESSION_MOVES} answers.
 *
 * <p>The trainer does not reach Stockfish itself: the caller passes an {@link Engine}, so the
 * training module stays independent of the engine. Engine and Lichess work happens outside any
 * transaction; when either cannot answer, the session waits and {@link #proceed} tries again.
 */
public interface RepertoireTrainer {

    int SESSION_MOVES = 20;
    int OPPONENT_REPLIES = 5;
    int LEARNED_STREAK = 5;
    /** A wrong position comes back in the same session after this many other answers. */
    int RETRY_AFTER_ANSWERS = 3;
    /** Stockfish must prefer another move by at least this much before the trainer suggests it. */
    int BETTER_MOVE_CENTIPAWNS = 30;

    /**
     * Starts a session on one of the account's repertoires and takes it to the owner's first move.
     * {@code accessToken} is null without Lichess: the other side then plays only moves the
     * repertoire already holds, instead of the most played replies (owner decision 21).
     */
    Drill start(String accountId, long repertoireId, String accessToken, Engine engine);

    /** The session as it stands, without any engine or Lichess work. */
    java.util.Optional<Drill> current(String accountId, long sessionId);

    /** Takes a waiting session on: finds the owner's move or chooses the opponent's reply. */
    Drill proceed(String accountId, long sessionId, String accessToken, Engine engine);

    /** Checks the owner's move; a right move goes on to the opponent's reply. */
    Drill answer(String accountId, long sessionId, String uci, String accessToken, Engine engine);

    /**
     * Replaces the saved move at the shown position with Stockfish's preferred move, when the last
     * answer's feedback suggested one. The position's progress starts again.
     */
    Drill acceptBetterMove(String accountId, long sessionId, String uci);

    /** Ends a session early. */
    Drill stop(String accountId, long sessionId);

    /** A session's results. */
    java.util.Optional<Summary> summary(String accountId, long sessionId);

    /** Stockfish, as the caller reaches it. */
    interface Engine {

        /** Stockfish's best move from a position: {@code deep} for the saved move, quick otherwise. */
        Search best(ExplorerPosition position, boolean deep);
    }

    enum EngineStatus {
        READY,
        NO_PROFILE,
        PROFILE_OUTDATED,
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        FAILED
    }

    /** A search: the best move (UCI) and the score from White's side, centipawns or mate. */
    record Search(EngineStatus status, String uci, Integer centipawns, Integer mate) {

        public Search {
            Objects.requireNonNull(status);
            if ((status == EngineStatus.READY) != (uci != null)) {
                throw new IllegalArgumentException("Only a ready search has a move");
            }
            if (status == EngineStatus.READY && (centipawns == null) == (mate == null)) {
                throw new IllegalArgumentException("A ready search has exactly one score");
            }
        }

        public static Search failed(EngineStatus status) {
            return new Search(status, null, null, null);
        }
    }

    enum Stage {
        /** The owner is to move; the saved move is known. */
        YOUR_MOVE,
        /** The owner answered wrong and now plays the right move. */
        REPLAY,
        /** The trainer's next step could not be taken yet; {@link Drill#problem()} says why. */
        PENDING,
        FINISHED
    }

    /** Why a session waits. */
    enum Problem {
        ENGINE_NO_PROFILE,
        ENGINE_PROFILE_OUTDATED,
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        ENGINE_FAILED,
        LICHESS_RATE_LIMITED,
        LICHESS_UNAVAILABLE
    }

    /** A score from the owner's side: centipawns or mate (positive when the owner mates). */
    record Score(Integer centipawns, Integer mate) {

        public Score {
            if ((centipawns == null) == (mate == null)) {
                throw new IllegalArgumentException("A score is centipawns or mate");
            }
        }
    }

    /** A move with its SAN. */
    record PlayedMove(String uci, String san) {

        public PlayedMove {
            Objects.requireNonNull(uci);
            Objects.requireNonNull(san);
        }
    }

    /**
     * What the last answer showed. A wrong answer has the right move, the evaluations of both
     * (null when Stockfish could not give them), and the note after the right move (or else the
     * shown position's note); {@code betterMove} is
     * Stockfish's preferred move when it beats the saved one by {@value #BETTER_MOVE_CENTIPAWNS}
     * centipawns or more. {@code reply} is the opponent's reply that followed a right answer.
     */
    record Feedback(
            boolean right,
            PlayedMove played,
            PlayedMove expected,
            Score playedScore,
            Score expectedScore,
            String note,
            PlayedMove betterMove,
            Score betterScore,
            PlayedMove reply) {

        public Feedback {
            Objects.requireNonNull(played);
            Objects.requireNonNull(expected);
        }
    }

    /**
     * A session as the page shows it. {@code line} is the moves (UCI) from the repertoire's start
     * to {@code fen}; {@code newLine} is true when the shown position starts a new line, so the
     * page knows the previous line ended. {@code note} is the shown position's visible note.
     */
    record Drill(
            long sessionId,
            long repertoireId,
            String repertoireName,
            Repertoires.Color color,
            Stage stage,
            String startFen,
            List<String> line,
            String fen,
            boolean newLine,
            int answered,
            int limit,
            Feedback feedback,
            Problem problem,
            Long retryAfterSeconds,
            String note) {

        public Drill {
            Objects.requireNonNull(repertoireName);
            Objects.requireNonNull(color);
            Objects.requireNonNull(stage);
            Objects.requireNonNull(startFen);
            line = List.copyOf(line);
            Objects.requireNonNull(fen);
        }
    }

    /** A position the owner got wrong most, with the moves from the repertoire's start to it. */
    record WeakPosition(String fen, List<String> line, int wrong, int right) {

        public WeakPosition {
            Objects.requireNonNull(fen);
            line = List.copyOf(line);
        }
    }

    /**
     * A session's results: answers right first time out of all, positions met for the first time,
     * the repertoire's learned positions out of those it has met, and its weakest positions.
     */
    record Summary(
            long sessionId,
            long repertoireId,
            boolean finished,
            int answered,
            int rightFirst,
            int newPositions,
            int learned,
            int known,
            List<WeakPosition> weakest) {

        public Summary {
            weakest = List.copyOf(weakest);
        }
    }

    /** A request the trainer refuses. */
    final class TrainerException extends RuntimeException {
        private static final long serialVersionUID = 1L;


        public enum Reason {
            NOT_FOUND,
            FINISHED,
            /** The session is not waiting for this: a stale or repeated request. */
            WRONG_STAGE,
            ILLEGAL_MOVE,
            NO_BETTER_MOVE
        }

        private final Reason reason;

        public TrainerException(Reason reason) {
            super(reason.name());
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }
}
