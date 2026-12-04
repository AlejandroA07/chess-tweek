package com.chesstweek.training;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.training.ThinkingPractice.Answer;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.Step;

/**
 * Thinking Practice, Guided Game: an untimed game against local Stockfish at a chosen rating, from
 * the standard starting position or from a position reached by earlier moves, such as one of the
 * owner's own games, with the routine's checklist before every owner move. This module
 * keeps the game and decides what may happen next; the engine's judgements and moves are supplied
 * by the caller, which reaches the engine. Every action is scoped to an authorized account ID.
 *
 * <p>Each owner move is a committed attempt with its routine answers and Stockfish's review. A move
 * Stockfish finds no error in is kept at once. After an inaccuracy, mistake, blunder, or a missed
 * or allowed mate, the owner keeps it or retries from the position before it; a retried attempt stays recorded, so
 * a game with retries is never presented as untouched. A game is discarded by default: starting a
 * new game deletes the account's unsaved ones. A saved game is kept to continue later. Guided
 * Games count in no game statistics and create no Own Puzzles.
 */
public interface GuidedGames {

    /** The most saved games one account keeps. */
    int MAX_SAVED = 200;
    /** The most plies a game holds. */
    int MAX_PLIES = 600;
    /** The most attempts at one owner move. */
    int MAX_ATTEMPTS = 50;
    int MAX_TITLE_LENGTH = 120;
    /** Stockfish's limited-strength rating range, as the game-review engine player defines it. */
    int MIN_RATING = 1320;
    int MAX_RATING = 3190;
    int DEFAULT_RATING = 1500;
    /** The most moves of a review line. */
    int MAX_LINE_MOVES = 8;
    /** The most plies played before a game starts, such as the owner's own game up to a chosen move. */
    int MAX_OPENING_PLIES = 200;

    /**
     * Starts a game, deleting the account's unsaved games. {@code startFen} is a legal standard
     * position, null for the standard starting position; {@code openingMoves} are UCI moves
     * played from it before the game begins. The game must not have ended after them.
     */
    Game start(String accountId, Side ownerSide, int rating, String startFen, List<String> openingMoves);

    Optional<Game> game(String accountId, long gameId);

    /** The account's saved games, the most recently saved first. */
    List<Summary> saved(String accountId);

    /**
     * Commits the owner's move at {@code ply} with the routine answers and Stockfish's review of
     * it. A move without an error or mate event is kept at once; otherwise the game waits for
     * Keep or Retry.
     */
    Outcome propose(
            String accountId, long gameId, int ply, HelpLevel helpLevel, Response response, Review review);

    /** Keeps the move under review at {@code ply}; the game ends or waits for Stockfish. */
    Outcome keep(String accountId, long gameId, int ply);

    /** Sets aside the move under review at {@code ply}; the owner moves again from the same position. */
    Outcome retry(String accountId, long gameId, int ply);

    /** Plays Stockfish's {@code move} at {@code ply}; the game ends or waits for the owner. */
    Outcome reply(String accountId, long gameId, int ply, String move);

    /** Ends an unfinished game by the owner's choice. */
    Outcome stop(String accountId, long gameId);

    /** Keeps the game, with an optional title, so it is not discarded. */
    SaveOutcome save(String accountId, long gameId, String title);

    /** Deletes the account's game, saved or not; false when there is none. */
    boolean delete(String accountId, long gameId);

    /** Deletes every unsaved game of every account; returns how many. Run when the application starts. */
    int discardUnsaved();

    enum Side {
        WHITE,
        BLACK
    }

    enum Phase {
        /** The owner works through the routine and commits a move. */
        OWNER_TO_MOVE,
        /** The owner's move is judged; the owner keeps or retries it. */
        REVIEW,
        /** Stockfish is to move. */
        ENGINE_TO_MOVE,
        FINISHED
    }

    enum Result {
        WHITE_WINS,
        BLACK_WINS,
        DRAW,
        /** The owner ended the game before its end on the board. */
        STOPPED
    }

    enum Ending {
        CHECKMATE,
        STALEMATE,
        INSUFFICIENT_MATERIAL,
        THREEFOLD_REPETITION,
        FIFTY_MOVE_RULE,
        /** The game reached {@value #MAX_PLIES} plies; it is scored as a draw. */
        MOVE_LIMIT,
        STOPPED
    }

    enum AttemptState {
        PENDING,
        KEPT,
        RETRIED
    }

    enum Outcome {
        DONE,
        /** Not this account's game. */
        NOT_FOUND,
        /** The game is not at this ply or phase: a stale, repeated, or late request. */
        STALE,
        ILLEGAL_MOVE,
        /** Missing or misshapen answers, review, or help level; or the attempt limit is reached. */
        INVALID
    }

    enum SaveOutcome {
        SAVED,
        NOT_FOUND,
        /** The account already keeps {@value #MAX_SAVED} saved games. */
        FULL
    }

    /**
     * Stockfish's review of one owner move, from the position before it. {@code label} is
     * {@code none}, {@code inaccuracy}, {@code mistake}, or {@code blunder}; {@code mateEvent} is
     * {@code none}, {@code missed_mate}, or {@code allowed_mate}. {@code lossPercentagePoints} is
     * the drop in the owner's expected score, 0 to 100. {@code bestLine} starts with Stockfish's
     * better move; {@code answerLine} is its line after the owner's move, empty when the move
     * ended the game. Lines are UCI. Expected scores are White's, 0 to 2000.
     */
    record Review(
            String label,
            String mateEvent,
            double lossPercentagePoints,
            int whiteExpectedBefore,
            int whiteExpectedAfter,
            List<String> bestLine,
            List<String> answerLine) {

        public Review {
            Objects.requireNonNull(label);
            Objects.requireNonNull(mateEvent);
            bestLine = List.copyOf(bestLine);
            answerLine = List.copyOf(answerLine);
        }
    }

    /** A review as shown, with each line also in standard notation. */
    record ReviewView(Review review, List<String> bestLineSan, List<String> answerLineSan) {}

    /**
     * One committed owner move with its answers and review. {@code review} is null for a retried
     * attempt at the position the owner is moving from again, so Stockfish's better move stays
     * hidden while the owner reasons; it is shown once the next move is committed.
     */
    record Attempt(
            int attemptNumber,
            String move,
            String moveSan,
            HelpLevel helpLevel,
            Map<Step, Answer> answers,
            ReviewView review,
            AttemptState state) {}

    /**
     * One move of the game. An owner move lists every attempt at it, the kept one last; a
     * Stockfish move has none.
     */
    record Move(int ply, String move, String san, boolean byOwner, List<Attempt> attempts) {}

    /**
     * A game. {@code ply} is the next ply, the number of moves played, counting the opening moves:
     * the first {@code openingPlies} moves, played before the game began, by neither the owner nor
     * Stockfish. {@code previousFen} and {@code lastMove} are null before the first move. {@code pending} is the attempt under
     * review, set only in {@link Phase#REVIEW}. {@code result} and {@code ending} are set only
     * when finished.
     */
    record Game(
            long id,
            Side ownerSide,
            int rating,
            boolean saved,
            String title,
            Phase phase,
            Result result,
            Ending ending,
            String startFen,
            int openingPlies,
            String fen,
            String previousFen,
            String lastMove,
            String lastMoveSan,
            int ply,
            List<Move> moves,
            List<Attempt> retriedHere,
            Attempt pending,
            Instant startedAt) {}

    /** A saved game in the list; the counts are of kept owner moves and of retried attempts. */
    record Summary(
            long id,
            String title,
            Side ownerSide,
            int rating,
            int plies,
            Phase phase,
            Result result,
            int inaccuracies,
            int mistakes,
            int blunders,
            int retries,
            Instant savedAt) {}
}
