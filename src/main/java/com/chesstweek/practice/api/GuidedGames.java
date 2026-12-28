package com.chesstweek.practice.api;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import com.chesstweek.openings.api.OpeningExplorer;

/**
 * Thinking Practice, Guided Game: an untimed game from the standard starting position or from a
 * position reached by earlier moves, such as one of the owner's own games, with the routine's
 * checklist before every owner move. The opponent is local Stockfish at a chosen rating, or the
 * replies Lichess players rated 1400-1999 play most often in Rapid games, by rank or at random
 * within a range of ranks, with Stockfish at the game's rating where no games are left. This
 * module keeps the game and decides what may happen next; the engine's judgements and moves and
 * the chosen replies are supplied by the caller, which reaches the engine and Lichess. Every
 * action is scoped to an authorized account ID.
 *
 * <p>A move is kept at once (owner decision, 2026-12-09). One Stockfish judged has an attempt with
 * its review; with the verdicts off it has none, and either side's move can be judged later
 * (docs/specs/explorer.md, "The switches"). Any move can be taken back: the game returns to the
 * position before it, where an owner's judged move stays recorded as retried, so a game with
 * judged retries is never presented as untouched. A game is discarded by default: starting a new game
 * deletes the account's unsaved ones. A saved game is kept to continue later. Guided Games count
 * in no game statistics and create no Own Puzzles.
 */
public interface GuidedGames {

    /** The most saved games one account keeps. */
    int MAX_SAVED = 200;
    /** The most plies a game holds. */
    int MAX_PLIES = 600;
    /** The most attempts at one owner move. */
    int MAX_ATTEMPTS = 50;
    int MAX_TITLE_LENGTH = 120;
    /** Stockfish's rating range, as the games module's engine player defines it. */
    int MIN_RATING = 400;
    /** Full strength, the step after 3150; new choices go in steps of 50 (docs/specs/bot-games.md, decision 7). */
    int MAX_RATING = 3200;
    /** The most moves of a review line. */
    int MAX_LINE_MOVES = 8;
    /** The most plies played before a game starts, such as the owner's own game up to a chosen move. */
    int MAX_OPENING_PLIES = 200;
    /** The lowest-ranked common reply that can be chosen: the explorer lists this many moves. */
    int MAX_REPLY_RANK = OpeningExplorer.LISTED_MOVES;
    /** Common replies come from Lichess Rapid games (owner decision, 2026-12-09)... */
    Set<OpeningExplorer.Speed> COMMON_REPLY_SPEEDS = Set.of(OpeningExplorer.Speed.RAPID);
    /** ...between players rated 1400 and 1999: the owner's level up to their first milestone. */
    Set<OpeningExplorer.RatingGroup> COMMON_REPLY_RATINGS = Set.of(
            OpeningExplorer.RatingGroup.R1400, OpeningExplorer.RatingGroup.R1600, OpeningExplorer.RatingGroup.R1800);
    /** The longest routine answer kept for one step. */
    int MAX_ANSWER_LENGTH = 1000;

    /** The routine's four steps, answered before every owner move. */
    enum Step {
        READ,
        CHOOSE,
        TEST,
        VERIFY
    }

    /** How much of the routine's prompting the owner used for a move, from most to least. */
    enum HelpLevel {
        FULL,
        CUES,
        NONE
    }

    /** One step's answer: free text, or an explicit Not sure (text then optional). */
    record Answer(String text, boolean notSure) {}

    /** The committed response; {@code move} is null exactly when {@code moveNotSure}. */
    record Response(Map<Step, Answer> answers, String move, boolean moveNotSure) {}

    /**
     * Starts a game, deleting the account's unsaved games. {@code startFen} is a legal standard
     * position, null for the standard starting position; {@code openingMoves} are UCI moves
     * played from it before the game begins. The game must not have ended after them.
     */
    Game start(
            String accountId, Side ownerSide, int rating, String startFen, List<String> openingMoves, Opponent opponent);

    /**
     * Starts a game that already has these moves, UCI from {@code startFen} (null for the standard
     * starting position), deleting the account's unsaved games. They are moves of the game: the
     * owner's side played its own, and each can be judged and replaced. Empty, changing nothing,
     * when the position or a move is not legal, there are more than {@value #MAX_OPENING_PLIES}
     * moves, or the game has ended after them.
     */
    Optional<Game> startLine(
            String accountId, Side ownerSide, int rating, String startFen, List<String> moves, Opponent opponent);

    Optional<Game> game(String accountId, long gameId);

    /** The account's saved games, the most recently saved first. */
    List<Summary> saved(String accountId);

    /**
     * Commits and keeps the owner's move at {@code ply} with the routine answers and Stockfish's
     * review of it; the game ends or waits for the opponent.
     */
    Outcome propose(
            String accountId, long gameId, int ply, HelpLevel helpLevel, Response response, Review review);

    /**
     * Keeps the owner's move at {@code ply} without a review, as with the verdicts switched off;
     * the game ends or waits for the opponent.
     */
    Outcome playUnjudged(String accountId, long gameId, int ply, String move);

    /**
     * Keeps Stockfish's review of a move already played at {@code ply}, by either side:
     * {@code move}, from the position {@code fenBefore}. Stale when the game no longer has that
     * move there; a move that has a review keeps the one it has.
     */
    Outcome keepReview(String accountId, long gameId, int ply, String fenBefore, String move, Review review);

    /**
     * Takes back the move at {@code ply}, by either side but not one played before the game began,
     * and every move after it: whoever is to move there moves again. An owner's judged move stays
     * recorded as retried. A finished game, stopped or ended on the board, is unfinished again.
     */
    Outcome takeBack(String accountId, long gameId, int ply);

    /**
     * Plays the opponent's {@code move} at {@code ply}; the game ends or waits for the owner.
     * {@code choice} says how a common reply was chosen; it is null for Stockfish's move.
     */
    Outcome reply(String accountId, long gameId, int ply, String move, ReplyChoice choice);

    /** Plays Stockfish's {@code move} at {@code ply}. */
    default Outcome reply(String accountId, long gameId, int ply, String move) {
        return reply(accountId, gameId, ply, move, null);
    }

    /** Plays the opponent's {@code move} at {@code ply}, chosen by the owner (Manual). */
    Outcome chooseReply(String accountId, long gameId, int ply, String move);

    /**
     * Hands the owner's side to the opponent and gives the owner the other one, from the current
     * position at {@code ply}; the game waits for whichever side is to move. Earlier moves keep who
     * played them. Only an unfinished game can switch.
     */
    Outcome switchSide(String accountId, long gameId, int ply);

    /** Sets who the opponent is and Stockfish's rating for the rest of the game. */
    Outcome setOpponent(String accountId, long gameId, Opponent opponent, int rating);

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
        /** The opponent is to move: Stockfish, or a common reply. */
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
        KEPT,
        /** Taken back, or set aside before 2026-12-09 when an error waited for Keep or Retry. */
        RETRIED
    }

    enum Outcome {
        DONE,
        /** Not this account's game. */
        NOT_FOUND,
        /** The game is not at this ply or phase: a stale, repeated, or late request. */
        STALE,
        ILLEGAL_MOVE,
        /**
         * Missing or misshapen answers, review, help level, or reply choice; the attempt limit is
         * reached; or a move from before the game began.
         */
        INVALID
    }

    /**
     * Who plays the other side. Games are started against common replies; Stockfish as the whole
     * opponent remains only for games saved before 2026-12-09. {@code rankFrom} and {@code rankTo}
     * are 0 for Stockfish; for common replies they are the ranks to choose from, 1 being the most played, at most
     * {@value #MAX_REPLY_RANK}. The same rank twice always plays that rank; a range plays one of
     * its ranks at random.
     */
    record Opponent(Kind kind, int rankFrom, int rankTo) {

        public enum Kind {
            STOCKFISH,
            COMMON_REPLIES
        }

        public Opponent {
            Objects.requireNonNull(kind);
            boolean valid = kind == Kind.STOCKFISH
                    ? rankFrom == 0 && rankTo == 0
                    : rankFrom >= 1 && rankFrom <= rankTo && rankTo <= MAX_REPLY_RANK;
            if (!valid) {
                throw new IllegalArgumentException("Reply ranks are invalid");
            }
        }

        public static Opponent stockfish() {
            return new Opponent(Kind.STOCKFISH, 0, 0);
        }

        public static Opponent commonReplies(int rankFrom, int rankTo) {
            return new Opponent(Kind.COMMON_REPLIES, rankFrom, rankTo);
        }
    }

    /**
     * How a common reply was chosen: its {@code rank} among the {@code listed} most played moves,
     * 1 being the most played, and the number of {@code games} it was played in.
     */
    record ReplyChoice(int rank, int listed, long games) {

        public ReplyChoice {
            if (rank < 1 || rank > listed || listed > MAX_REPLY_RANK || games < 1) {
                throw new IllegalArgumentException("Reply choice is invalid");
            }
        }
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
     * ended the game. {@code secondLine} starts with Stockfish's second choice from the same
     * search, a move other than the first of {@code bestLine}; it is empty when the search gave
     * one line only. Lines are UCI. Expected scores are White's, 0 to 2000. {@code whiteCpAfter}
     * or {@code whiteMateAfter} is Stockfish's score after the move from White's side, never both;
     * both are null when the move ended the game or the score was not kept.
     */
    record Review(
            String label,
            String mateEvent,
            double lossPercentagePoints,
            int whiteExpectedBefore,
            int whiteExpectedAfter,
            List<String> bestLine,
            List<String> answerLine,
            List<String> secondLine,
            Integer whiteCpAfter,
            Integer whiteMateAfter) {

        public Review {
            Objects.requireNonNull(label);
            Objects.requireNonNull(mateEvent);
            bestLine = List.copyOf(bestLine);
            answerLine = List.copyOf(answerLine);
            secondLine = List.copyOf(secondLine);
            if (whiteCpAfter != null && whiteMateAfter != null) {
                throw new IllegalArgumentException("A score is centipawns or mate");
            }
        }

        /** A review without a score after the move. */
        public Review(String label, String mateEvent, double lossPercentagePoints, int whiteExpectedBefore,
                int whiteExpectedAfter, List<String> bestLine, List<String> answerLine, List<String> secondLine) {
            this(label, mateEvent, lossPercentagePoints, whiteExpectedBefore, whiteExpectedAfter, bestLine,
                    answerLine, secondLine, null, null);
        }

        /** A review without Stockfish's second choice. */
        public Review(String label, String mateEvent, double lossPercentagePoints, int whiteExpectedBefore,
                int whiteExpectedAfter, List<String> bestLine, List<String> answerLine) {
            this(label, mateEvent, lossPercentagePoints, whiteExpectedBefore, whiteExpectedAfter, bestLine,
                    answerLine, List.of());
        }
    }

    /** A review as shown, with each line also in standard notation. */
    record ReviewView(Review review, List<String> bestLineSan, List<String> answerLineSan, List<String> secondLineSan) {}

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
     * One move of the game. An owner move lists every judged attempt at it, the kept one last, or
     * none kept while it has no review; an opponent move lists only its review, if it has one, as
     * a kept attempt. {@code reply} says how a common reply was chosen; it is null for
     * owner, opening, Stockfish, and manual moves. {@code manual} marks an opponent move the owner
     * chose. {@code fen} is the position after the move, with its castling rights, en passant
     * square, and move counters, so it can be looked up exactly.
     */
    record Move(
            int ply, String move, String san, boolean byOwner, List<Attempt> attempts, ReplyChoice reply, boolean manual,
            String fen) {}

    /**
     * A game. {@code ply} is the next ply, the number of moves played, counting the opening moves:
     * the first {@code openingPlies} moves, played before the game began, by neither the owner nor
     * the opponent. {@code previousFen} and {@code lastMove} are null before the first move.
     * {@code result} and {@code ending} are set only when finished.
     */
    record Game(
            long id,
            Side ownerSide,
            int rating,
            Opponent opponent,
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
            Instant startedAt) {}

    /**
     * A saved game in the list; the counts are of kept owner moves and of retried attempts.
     * {@code judged} is how many of those moves have Stockfish's review: without any, no errors says nothing.
     */
    record Summary(
            long id,
            String title,
            Side ownerSide,
            int rating,
            Opponent opponent,
            int plies,
            Phase phase,
            Result result,
            int judged,
            int inaccuracies,
            int mistakes,
            int blunders,
            int retries,
            Instant savedAt) {}
}
