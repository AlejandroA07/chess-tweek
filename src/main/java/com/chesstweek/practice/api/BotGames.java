package com.chesstweek.practice.api;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.games.api.GameRef;

/**
 * Play a game (docs/specs/bot-games.md): a clean game against Stockfish at a chosen rating, with a
 * clock for each side and nothing else. The server keeps both clocks. One game is played at a time;
 * a finished one is stored in Games and counts toward beating its rating. The bot's moves are
 * supplied by the caller, which reaches the engine. Every action is scoped to an authorized account.
 */
public interface BotGames {

    /** Minutes for each side, for the whole game (decision 3); the first choice is the usual one. */
    int DEFAULT_MINUTES = 10;
    List<Integer> MINUTES = List.of(3, 5, 10, 15, 30, 60);
    /** Wins in a row that beat a rating (decision 9). */
    int WINS_TO_BEAT = 5;
    /** The most plies a game holds; it is then drawn. */
    int MAX_PLIES = 600;
    /** The most openings chosen for one game. */
    int MAX_OPENINGS = 50;
    int MAX_OPENING_NAME = 160;

    /** The account's unfinished game, or else its last one, whose settings start the next. */
    Optional<Game> latest(String accountId);

    Optional<Game> game(String accountId, long gameId);

    /** Results at every rating played, lowest first. */
    List<RatingRecord> records(String accountId);

    /** Openings of the opening list whose name holds every word of the text, best matches first. */
    List<NamedOpening> searchOpenings(String text);

    /**
     * Sets up a game, with the bot playing one of the openings at random and the owner the other
     * side (decision 11), or without openings with the owner playing {@code ownerSide}. It is under
     * way from the owner's first move; until then the next one set up takes its place.
     */
    Started start(String accountId, int rating, int minutes, Side ownerSide, List<Opening> openings);

    /** Plays the owner's move at {@code ply}; past their time, the game is lost instead. */
    Outcome move(String accountId, long gameId, int ply, String uci);

    /** The bot's opening moves in this position (decision 13), or none once the game has left its line. */
    List<String> bookMoves(String accountId, long gameId);

    /** Plays the bot's move at {@code ply}; the bot has no clock. */
    Outcome reply(String accountId, long gameId, int ply, String uci);

    /** Resigns: a loss, like checkmate. Before the owner's first move it only takes the game away. */
    Outcome resign(String accountId, long gameId);

    /** Ends the game if the owner's time has run out; otherwise changes nothing. */
    Outcome checkClock(String accountId, long gameId);

    enum Side {
        WHITE,
        BLACK;

        public Side opposite() {
            return this == WHITE ? BLACK : WHITE;
        }
    }

    enum Ending {
        CHECKMATE,
        STALEMATE,
        INSUFFICIENT_MATERIAL,
        THREEFOLD_REPETITION,
        FIFTY_MOVE_RULE,
        MOVE_LIMIT,
        RESIGNATION,
        TIMEOUT
    }

    enum Result {
        WIN,
        DRAW,
        LOSS
    }

    enum Outcome {
        DONE,
        /** The game was taken away before the owner's first move, and counts nowhere. */
        CANCELLED,
        NOT_FOUND,
        /** The game is past this move, or finished. */
        STALE,
        ILLEGAL_MOVE
    }

    enum StartOutcome {
        STARTED,
        /** The owner has already moved in a game that is not over. */
        IN_PROGRESS,
        /** A chosen repertoire no longer exists. */
        REPERTOIRE_NOT_FOUND,
        /** A chosen name is not in the opening list. */
        OPENING_NOT_FOUND
    }

    /** {@code game} is present when the game started. */
    record Started(StartOutcome outcome, Game game) {}

    /** An opening to choose: exactly one of a repertoire and a name of the opening list. */
    record Opening(Long repertoireId, String name) {

        public Opening {
            if ((repertoireId == null) == (name == null)) {
                throw new IllegalArgumentException("Either a repertoire or an opening name");
            }
        }
    }

    /** A name of the opening list and the side the bot plays it from (decision 12). */
    record NamedOpening(String name, Side botSide) {

        public NamedOpening {
            Objects.requireNonNull(name);
            Objects.requireNonNull(botSide);
        }
    }

    /**
     * A game as it stands now, with its moves in UCI from the starting position. {@code ownerMs} is
     * the owner's time left at this moment, running down while {@code clockRunning}. {@code ending}, {@code result} and {@code stored} are null until
     * the game is finished.
     */
    record Game(
            long id,
            Side ownerSide,
            int rating,
            int minutes,
            List<Opening> openings,
            List<String> moves,
            boolean ownerToMove,
            String fen,
            long ownerMs,
            boolean clockRunning,
            Ending ending,
            Result result,
            GameRef stored) {

        public Game {
            openings = List.copyOf(openings);
            moves = List.copyOf(moves);
        }

        public int ply() {
            return moves.size();
        }

        public boolean finished() {
            return ending != null;
        }
    }

    record RatingRecord(int rating, int wins, int draws, int losses, int streak, boolean beaten) {}
}
