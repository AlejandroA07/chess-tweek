package com.chesstweek.practice.application;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.chesstweek.practice.api.GuidedGames;

/** Where Guided Games are kept; infrastructure implements it with the database. */
public interface GuidedGameStore {

    /**
     * Deletes the account's unsaved games, then stores a new one from {@code startFen} with its
     * opening moves as the first moves; returns its ID.
     */
    long start(String accountId, GuidedGames.Side side, int rating, GuidedGames.Opponent opponent,
            GuidedGames.Phase phase, String startFen, List<String> openingMoves, long timestamp);

    Optional<GameRow> game(String accountId, long gameId);

    List<MoveRow> moves(long gameId);

    List<AttemptRow> attempts(long gameId);

    /**
     * Moves the game from {@code from} to {@code to} when it has exactly {@code ply} moves;
     * false, changing nothing, otherwise.
     */
    boolean movePhase(
            String accountId, long gameId, int ply, GuidedGames.Phase from, GuidedGames.Phase to);

    void insertAttempt(long gameId, int ply, int attemptNumber, String move,
            GuidedGames.AttemptState state, GuidedGames.HelpLevel helpLevel, GuidedGames.Review review,
            Map<GuidedGames.Step, GuidedGames.Answer> answers, long timestamp);

    /**
     * Takes the game back to the position before the move at {@code ply}, when the game is in
     * {@code phase} with exactly {@code plies} moves: an owner's judged move there becomes retried,
     * an opponent's review and later moves and attempts are deleted, and the unfinished game waits
     * in {@code next}. False, changing nothing, when the game has moved on.
     */
    boolean takeBack(String accountId, long gameId, int ply, GuidedGames.Phase phase, int plies, GuidedGames.Phase next);

    void insertMove(long gameId, int ply, String move, boolean byOwner);

    /**
     * Stores a move; {@code reply} says how a common reply was chosen, null for any other move, and
     * {@code manual} marks an opponent move the owner chose.
     */
    void insertMove(
            long gameId, int ply, String move, boolean byOwner, GuidedGames.ReplyChoice reply, boolean manual);

    /**
     * Gives the owner {@code side} in an unfinished game with exactly {@code plies} moves, waiting in
     * {@code phase}; false, changing nothing, when the game has moved on or is finished.
     */
    boolean switchSide(String accountId, long gameId, int plies, GuidedGames.Side side, GuidedGames.Phase phase);

    /** Sets the opponent and Stockfish's rating; false when the game is not the account's. */
    boolean setOpponent(String accountId, long gameId, GuidedGames.Opponent opponent, int rating);

    /** Finishes the game; the phase must already be {@code finished}. */
    void finish(long gameId, GuidedGames.Result result, GuidedGames.Ending ending);

    /** Ends an unfinished game as stopped; false when it is finished or not the account's. */
    boolean stop(String accountId, long gameId);

    int savedCount(String accountId);

    /** Saves the game with its title; false when it is not the account's. */
    boolean save(String accountId, long gameId, String title, long timestamp);

    int deleteAllUnsaved();

    boolean delete(String accountId, long gameId);

    List<GuidedGames.Summary> saved(String accountId);

    record GameRow(
            long id,
            GuidedGames.Side ownerSide,
            int rating,
            boolean saved,
            String title,
            GuidedGames.Phase phase,
            GuidedGames.Result result,
            GuidedGames.Ending ending,
            Instant startedAt,
            String startFen,
            int openingPlies,
            GuidedGames.Opponent opponent) {}

    /** {@code reply} says how a common reply was chosen, null for any other move; {@code manual} marks an owner-chosen reply. */
    record MoveRow(int ply, String move, boolean byOwner, GuidedGames.ReplyChoice reply, boolean manual) {}

    record AttemptRow(
            int ply,
            int attemptNumber,
            String move,
            GuidedGames.HelpLevel helpLevel,
            GuidedGames.AttemptState state,
            GuidedGames.Review review,
            Map<GuidedGames.Step, GuidedGames.Answer> answers) {}
}
