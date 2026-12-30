package com.chesstweek.practice.api;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.games.api.GameRef;

/**
 * Play against Stockfish (docs/specs/bot-games.md): a clean game against Stockfish at a chosen rating, with
 * a clock for the owner if they want one. The server keeps the clock. One game is played at a time;
 * a finished one is stored in Games and counts toward beating its rating. The bot's moves are
 * supplied by the caller, which reaches the engine. Every action is scoped to an authorized account.
 */
public interface BotGames {

    /** The owner's minutes for the whole game: what the timer starts at, and the most it takes. */
    int DEFAULT_MINUTES = 10;
    int MAX_MINUTES = 180;
    /** Wins in a row that beat a rating (decision 9). */
    int WINS_TO_BEAT = 5;
    /** The most plies a game holds; it is then drawn. */
    int MAX_PLIES = 600;
    /** The most openings chosen for one game. */
    int MAX_OPENINGS = 50;
    int MAX_OPENING_NAME = 160;
    /** How far behind, in hundredths of a pawn, the owner is losing: aborting then ends the streak. */
    int LOSING_CENTIPAWNS = 200;
    /** How far ahead, in hundredths of a pawn, the bot may be and still agree to a draw. */
    int DRAW_CENTIPAWNS = 50;

    /** The account's unfinished game, or else its last one, whose settings start the next. */
    Optional<Game> latest(String accountId);

    Optional<Game> game(String accountId, long gameId);

    /** Results at every rating played, lowest first. */
    List<RatingRecord> records(String accountId);

    /** Openings of the opening list whose name holds every word of the text, best matches first. */
    List<NamedOpening> searchOpenings(String text);

    /** The side the bot plays a listed opening from; empty for a name that is not in the list. */
    Optional<Side> openingSide(String name);

    /**
     * Sets up a game, with the bot playing one of the openings at random and the owner the other
     * side (decision 11), or without openings with the owner playing {@code ownerSide}. It is under
     * way from the owner's first move; until then the next one set up takes its place.
     * Only a {@code timed} game has a clock; without one the minutes are kept for the next game.
     * A {@code casual} game counts in no rating, lets the owner take moves back, and has no clock.
     */
    Started start(String accountId, int rating, int minutes, boolean timed, Side ownerSide,
            List<Opening> openings, boolean casual);

    /** Plays the owner's move at {@code ply}; past their time, the game is lost instead. */
    Outcome move(String accountId, long gameId, int ply, String uci);

    /** The bot's opening moves in this position (decision 13), or none once the game has left its line. */
    List<String> bookMoves(String accountId, long gameId);

    /**
     * Plays the bot's move after exactly {@code moves}, the ones it was chosen for: after a move is
     * taken back, another game can stand at the same ply. The bot has no clock.
     */
    Outcome reply(String accountId, long gameId, List<String> moves, String uci);

    /**
     * Takes back the owner's last move and the bot's answer to it, on the owner's move at {@code ply}.
     * Only in a casual game.
     */
    Outcome takeBack(String accountId, long gameId, int ply);

    /** Resigns: a loss, like checkmate. Before the owner's first move it only takes the game away. */
    Outcome resign(String accountId, long gameId);

    /** Ends the game at {@code ply} as a draw by agreement, on the owner's move and after their first one. */
    Outcome agreeDraw(String accountId, long gameId, int ply);

    /**
     * Takes away the game at {@code ply}: it is not stored and counts nowhere. With
     * {@code endsStreak} the winning streak at its rating ends, unless the game would not have counted.
     */
    Outcome abort(String accountId, long gameId, int ply, boolean endsStreak);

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
        TIMEOUT,
        AGREEMENT
    }

    enum Result {
        WIN,
        DRAW,
        LOSS
    }

    enum Outcome {
        DONE,
        /** The game was taken away. */
        CANCELLED,
        NOT_FOUND,
        /** The game is past this move, or finished. */
        STALE,
        ILLEGAL_MOVE,
        /** A rated game takes no move back and gives no hint. */
        RATED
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
     * A game as it stands now, with its moves in UCI from the starting position; {@code sans} are the
     * same moves as they are written, and {@code positions} are given as FEN, the starting one first.
     * {@code ownerMs} is the owner's time left at this moment, running down while {@code clockRunning}, and means nothing
     * in a game that is not {@code timed}. {@code ending}, {@code result} and {@code stored} are null
     * until the game is finished.
     */
    record Game(
            long id,
            Side ownerSide,
            int rating,
            int minutes,
            boolean timed,
            List<Opening> openings,
            List<String> moves,
            List<String> sans,
            List<String> positions,
            boolean ownerToMove,
            long ownerMs,
            boolean clockRunning,
            boolean casual,
            Ending ending,
            Result result,
            GameRef stored) {

        public Game {
            openings = List.copyOf(openings);
            moves = List.copyOf(moves);
            sans = List.copyOf(sans);
            positions = List.copyOf(positions);
        }

        /** The position now. */
        public String fen() {
            return positions.getLast();
        }

        public int ply() {
            return moves.size();
        }

        /** Whether the owner has made a move: White's first is ply 0, Black's ply 1. */
        public boolean started() {
            return ply() > (ownerSide == Side.WHITE ? 0 : 1);
        }

        public boolean finished() {
            return ending != null;
        }
    }

    /** {@code streak} is the present run of wins, and {@code bestStreak} the longest. */
    record RatingRecord(int rating, int wins, int draws, int losses, int streak, int bestStreak, boolean beaten) {}
}
