package com.chesstweek.openings.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Move statistics from the Lichess opening explorer, asked server-side and cached. The Lichess
 * games database needs the owner's token, which is used only for the upstream request and never
 * stored or returned; the Masters database and its games answer without a login, so they are
 * asked without one (docs/specs/platform-upgrade.md, owner decision 19).
 */
public interface OpeningExplorer {

    /** The most moves one answer lists, most played first. */
    int LISTED_MOVES = 12;

    /** Games played by titled masters over the board. */
    Answer masters(ExplorerPosition position);

    /** Lichess games, optionally narrowed to speeds and rating groups (empty means all). */
    Answer lichess(
            String accessToken,
            ExplorerPosition position,
            Set<Speed> speeds,
            Set<RatingGroup> ratings);

    /**
     * The full moves of one Lichess Masters game, downloaded the first time and saved after that,
     * since a Masters game never changes. It shares the explorer's single upstream request and
     * rate-limit wait.
     */
    GameAnswer mastersGame(String gameId);

    /** Whether text can be a Lichess Masters game id. */
    static boolean validGameId(String gameId) {
        return gameId != null && gameId.matches("[A-Za-z0-9]{8,12}");
    }

    enum Speed {
        ULTRA_BULLET("ultraBullet"),
        BULLET("bullet"),
        BLITZ("blitz"),
        RAPID("rapid"),
        CLASSICAL("classical"),
        CORRESPONDENCE("correspondence");

        private final String value;

        Speed(String value) {
            this.value = value;
        }

        public String value() {
            return value;
        }

        public static Optional<Speed> fromValue(String value) {
            for (Speed speed : values()) {
                if (speed.value.equals(value)) {
                    return java.util.Optional.of(speed);
                }
            }
            return java.util.Optional.empty();
        }
    }

    /** The Lichess explorer's rating groups; each runs from its value to the next one. */
    enum RatingGroup {
        R0(0),
        R1000(1000),
        R1200(1200),
        R1400(1400),
        R1600(1600),
        R1800(1800),
        R2000(2000),
        R2200(2200),
        R2500(2500);

        private final int lowest;

        RatingGroup(int lowest) {
            this.lowest = lowest;
        }

        public int lowest() {
            return lowest;
        }

        public static Optional<RatingGroup> fromValue(String value) {
            for (RatingGroup group : values()) {
                if (Integer.toString(group.lowest).equals(value)) {
                    return java.util.Optional.of(group);
                }
            }
            return java.util.Optional.empty();
        }
    }

    record Answer(Status status, Statistics statistics, Long retryAfterSeconds) {

        public enum Status {
            SUCCESS,
            UNAUTHORIZED,
            RATE_LIMITED,
            INVALID_RESPONSE,
            UNAVAILABLE
        }

        public Answer {
            Objects.requireNonNull(status);
            if ((status == Status.SUCCESS) != (statistics != null)) {
                throw new IllegalArgumentException("Only a successful answer has statistics");
            }
        }

        public static Answer success(Statistics statistics) {
            return new Answer(Status.SUCCESS, statistics, null);
        }

        public static Answer failed(Status status, Long retryAfterSeconds) {
            return new Answer(status, null, retryAfterSeconds);
        }
    }

    /**
     * One explorer answer. {@code stale} is true when Lichess could not be reached and an expired
     * cached answer is shown instead.
     */
    record Statistics(
            Opening opening,
            Results results,
            List<NextMove> moves,
            List<TopGame> topGames,
            Instant fetchedAt,
            boolean stale) {

        public Statistics {
            Objects.requireNonNull(results);
            Objects.requireNonNull(fetchedAt);
            moves = List.copyOf(moves);
            topGames = List.copyOf(topGames);
        }

        public Statistics asStale() {
            return new Statistics(opening, results, moves, topGames, fetchedAt, true);
        }
    }

    record Opening(String eco, String name) {

        public Opening {
            Objects.requireNonNull(eco);
            Objects.requireNonNull(name);
        }
    }

    record Results(long white, long draws, long black) {

        public Results {
            if (white < 0 || draws < 0 || black < 0) {
                throw new IllegalArgumentException("Counts cannot be negative");
            }
        }
    }

    record NextMove(String uci, String san, Integer averageRating, Results results, Opening opening) {

        public NextMove {
            Objects.requireNonNull(uci);
            Objects.requireNonNull(san);
            Objects.requireNonNull(results);
        }
    }

    record Player(String name, Integer rating, String title) {

        public Player {
            Objects.requireNonNull(name);
        }
    }

    record GameAnswer(Status status, MastersGame game, Long retryAfterSeconds) {

        public enum Status {
            SUCCESS,
            NOT_FOUND,
            UNAUTHORIZED,
            RATE_LIMITED,
            INVALID_RESPONSE,
            UNAVAILABLE
        }

        public GameAnswer {
            Objects.requireNonNull(status);
            if ((status == Status.SUCCESS) != (game != null)) {
                throw new IllegalArgumentException("Only a successful answer has a game");
            }
        }

        public static GameAnswer success(MastersGame game) {
            return new GameAnswer(Status.SUCCESS, game, null);
        }

        public static GameAnswer failed(Status status, Long retryAfterSeconds) {
            return new GameAnswer(status, null, retryAfterSeconds);
        }
    }

    /**
     * A Masters game read from its PGN. {@code result} is "1-0", "0-1", "1/2-1/2", or "*";
     * {@code movesUci} are its legal moves from the standard start, validated by replay.
     */
    record MastersGame(
            String id,
            Player white,
            Player black,
            String result,
            Integer year,
            String event,
            List<String> movesUci) {

        /** The longest game that is kept. */
        public static final int MAX_PLIES = 600;

        public MastersGame {
            Objects.requireNonNull(id);
            Objects.requireNonNull(white);
            Objects.requireNonNull(black);
            Objects.requireNonNull(result);
            movesUci = List.copyOf(movesUci);
            if (movesUci.size() > MAX_PLIES) {
                throw new IllegalArgumentException("Game is too long");
            }
        }
    }

    /** {@code winner} is "white", "black", or null for a draw. */
    record TopGame(String id, String uci, Player white, Player black, String winner, Integer year) {

        public TopGame {
            Objects.requireNonNull(id);
            Objects.requireNonNull(uci);
            Objects.requireNonNull(white);
            Objects.requireNonNull(black);
        }
    }
}
