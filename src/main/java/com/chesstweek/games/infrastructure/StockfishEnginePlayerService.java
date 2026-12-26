package com.chesstweek.games.infrastructure;

import java.security.SecureRandom;
import java.util.List;
import java.util.Optional;
import java.util.random.RandomGenerator;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.EngineStatus;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * One Stockfish move: the benchmarked profile's threads and hash, MultiPV 1, and the quick node
 * budget. From 1320, the lowest rating Stockfish knows, {@code UCI_LimitStrength} with
 * {@code UCI_Elo} weakens its choice of move; full strength has no limit. Below 1320 it plays at
 * Skill Level 0 with a one-ply search, and a share of its moves are any legal move at random.
 *
 * <p>The random share was measured (2026-12-25, Stockfish 19): Skill Level 0 with one ply drew
 * level with 1320 over 26 games, and each share below lost to the one before it by the rating
 * difference in the table over 1,300 to 1,700 games.
 */
@Service
class StockfishEnginePlayerService implements EnginePlayer {

    /** The lowest rating {@code UCI_Elo} takes, and the highest. */
    private static final int LOWEST_ELO = 1320;
    private static final int HIGHEST_ELO = 3190;
    /** Measured ratings, highest first, and the percentage of random moves that plays like each. */
    private static final double[][] RANDOM_MOVES = {{1320, 0}, {1040, 10}, {870, 20}, {640, 35}, {300, 60}};

    private final StockfishEngineAccess engine;
    private final EngineProfileStore profiles;
    private final RandomGenerator random;

    @Autowired
    StockfishEnginePlayerService(StockfishEngineAccess engine, EngineProfileStore profiles) {
        this(engine, profiles, new SecureRandom());
    }

    StockfishEnginePlayerService(StockfishEngineAccess engine, EngineProfileStore profiles, RandomGenerator random) {
        this.engine = engine;
        this.profiles = profiles;
        this.random = random;
    }

    @Override
    public Result move(ExplorerPosition position, int rating) {
        if (rating < MIN_RATING || rating > FULL_STRENGTH) {
            throw new IllegalArgumentException("Rating is outside the range");
        }
        if (!position.hasLegalMove()) {
            throw new IllegalArgumentException("The position has no legal move");
        }
        EngineProfile stored;
        try {
            stored = profiles.latest().orElse(null);
        } catch (DataAccessException exception) {
            return Result.failed(Status.FAILED);
        }
        if (stored == null && !engine.browserStandsInAfterTest()) {
            return Result.failed(Status.NO_PROFILE);
        }
        boolean weak = rating < LOWEST_ELO;
        boolean anyMove = weak && random.nextDouble(100) < randomMovePercentage(rating);
        var outcome = engine.withReadyEngine((connection, engineName) -> {
            EngineProfile profile = SearchProfile.of(stored, profiles, connection, engineName);
            if (profile == null) {
                return Result.failed(Status.PROFILE_OUTDATED);
            }
            connection.send("setoption name Threads value " + profile.threads());
            connection.send("setoption name Hash value " + profile.hashMb());
            connection.send("setoption name MultiPV value 1");
            // The rating is a bounded integer, so the commands hold nothing else.
            if (weak) {
                connection.send("setoption name Skill Level value 0");
            } else if (rating < FULL_STRENGTH) {
                connection.send("setoption name UCI_LimitStrength value true");
                connection.send("setoption name UCI_Elo value " + Math.min(rating, HIGHEST_ELO));
            }
            connection.send("ucinewgame");
            connection.send("isready");
            connection.awaitLine("readyok"::equals, line -> {},
                    EngineTimeouts.SETTINGS);
            // The FEN comes from a parsed, validated position, so it holds no line breaks.
            connection.send("position fen " + position.fen());
            connection.send(weak ? "go depth 1" : "go nodes " + profile.quickNodes());
            String bestMove = connection.awaitLine(line -> line.startsWith("bestmove "), line -> {},
                    EngineTimeouts.SEARCH);
            String[] parts = bestMove.split(" ");
            if (anyMove) {
                List<String> legal = position.legalMoves();
                return new Result(Status.READY, legal.get(random.nextInt(legal.size())));
            }
            // Engine output is untrusted: only a legal move is played.
            return (parts.length >= 2 ? ExplorerLine.play(position, List.of(parts[1])) : Optional.<ExplorerLine>empty())
                    .map(line -> new Result(Status.READY, line.steps().getFirst().uci()))
                    .orElse(Result.failed(Status.FAILED));
        });
        EngineStatus.State state = outcome.status().state();
        if (state == EngineStatus.State.BUSY) {
            return Result.failed(Status.ENGINE_BUSY);
        }
        if (state != EngineStatus.State.READY) {
            return Result.failed(Status.ENGINE_UNAVAILABLE);
        }
        return outcome.value() == null ? Result.failed(Status.FAILED) : outcome.value();
    }

    /** The share of random moves for a rating below {@link #LOWEST_ELO}, between the measured points. */
    static double randomMovePercentage(int rating) {
        for (int index = 1; index < RANDOM_MOVES.length; index++) {
            double[] above = RANDOM_MOVES[index - 1];
            double[] below = RANDOM_MOVES[index];
            if (rating >= below[0]) {
                return above[1] + (above[0] - rating) / (above[0] - below[0]) * (below[1] - above[1]);
            }
        }
        throw new IllegalArgumentException("Rating is below the measured ones");
    }
}
