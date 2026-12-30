package com.chesstweek.practice.application;

import java.util.List;
import java.util.Optional;

import com.chesstweek.practice.api.BotGames;

/** Where bot games and the results at each rating are kept; infrastructure implements it with the database. */
public interface BotGameStore {

    /** Deletes the account's finished games, then stores a new one without moves; returns its ID. */
    long start(String accountId, BotGames.Side ownerSide, int rating, int minutes, boolean timed,
            List<BotGames.Opening> openings, Integer openingPosition, boolean casual, long now);

    Optional<GameRow> latest(String accountId);

    Optional<GameRow> game(String accountId, long gameId);

    /**
     * Adds a move to an unfinished game with exactly {@code row}'s moves, and sets the owner's clock
     * and the time the game started; false, changing nothing, when the game has moved on.
     */
    boolean addMove(String accountId, GameRow row, String uci, long ownerMs, Long ownerSince, long startedAt);

    /** Finishes an unfinished game with exactly {@code row}'s moves; false when it has moved on. */
    boolean finish(String accountId, GameRow row, long ownerMs, BotGames.Ending ending, BotGames.Result result,
            String storedGameId, long now);

    /** Takes the last {@code plies} moves off an unfinished game with exactly {@code row}'s moves; false when it has moved on. */
    boolean takeBack(String accountId, GameRow row, int plies);

    /** Starts the count of wins in a row at a rating again. */
    void endStreak(String accountId, int rating);

    /** Deletes an unfinished game with exactly {@code row}'s moves; false when it has moved on. */
    boolean cancel(String accountId, GameRow row);

    /** Counts a result at a rating; the fifth win in a row beats it, for good. */
    void count(String accountId, int rating, BotGames.Result result, long now);

    List<BotGames.RatingRecord> records(String accountId);

    /**
     * {@code clocks} is the mover's time left after each move, in hundredths of a second. The bot has
     * no clock, so {@code botMs}, and with it the bot's entries, stay as the game was set up; so do
     * the owner's in a game that is not {@code timed}.
     */
    record GameRow(
            long id,
            BotGames.Side ownerSide,
            int rating,
            int minutes,
            boolean timed,
            List<BotGames.Opening> openings,
            Integer openingPosition,
            List<String> moves,
            List<Integer> clocks,
            long ownerMs,
            long botMs,
            Long ownerSince,
            long startedAt,
            boolean casual,
            BotGames.Ending ending,
            BotGames.Result result,
            String storedGameId) {

        public GameRow {
            openings = List.copyOf(openings);
            moves = List.copyOf(moves);
            clocks = List.copyOf(clocks);
        }

        public int ply() {
            return moves.size();
        }

        public boolean ownerToMove() {
            return (ply() % 2 == 0) == (ownerSide == BotGames.Side.WHITE);
        }

        /** Whether the owner has made a move: White's first is ply 0, Black's ply 1. */
        public boolean ownerHasMoved() {
            return ply() > (ownerSide == BotGames.Side.WHITE ? 0 : 1);
        }

        /** The opening the bot plays, if any. */
        public Optional<BotGames.Opening> opening() {
            return openingPosition == null ? Optional.empty() : Optional.of(openings.get(openingPosition));
        }
    }
}
