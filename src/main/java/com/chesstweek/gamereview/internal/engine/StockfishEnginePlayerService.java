package com.chesstweek.gamereview.internal.engine;

import java.util.List;

import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.gamereview.EnginePlayer;
import com.chesstweek.gamereview.EngineProfile;
import com.chesstweek.gamereview.EngineStatus;
import com.chesstweek.gamereview.internal.persistence.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * One limited-strength Stockfish move: the benchmarked profile's threads and hash, MultiPV 1,
 * {@code UCI_LimitStrength} with {@code UCI_Elo}, and the quick node budget. Stockfish weakens its
 * own choice of move to match the rating.
 */
@Service
class StockfishEnginePlayerService implements EnginePlayer {

    private final StockfishEngineAccess engine;
    private final EngineProfileStore profiles;

    StockfishEnginePlayerService(StockfishEngineAccess engine, EngineProfileStore profiles) {
        this.engine = engine;
        this.profiles = profiles;
    }

    @Override
    public Result move(ExplorerPosition position, int rating) {
        if (rating < MIN_RATING || rating > MAX_RATING) {
            throw new IllegalArgumentException("Rating is outside the limited-strength range");
        }
        if (!position.hasLegalMove()) {
            throw new IllegalArgumentException("The position has no legal move");
        }
        EngineProfile profile;
        try {
            profile = profiles.latest().orElse(null);
        } catch (DataAccessException exception) {
            return Result.failed(Status.FAILED);
        }
        if (profile == null) {
            return Result.failed(Status.NO_PROFILE);
        }
        var outcome = engine.withReadyEngine((connection, engineName) -> {
            if (!engineName.equals(profile.engineName())) {
                return Result.failed(Status.PROFILE_OUTDATED);
            }
            connection.send("setoption name Threads value " + profile.threads());
            connection.send("setoption name Hash value " + profile.hashMb());
            connection.send("setoption name MultiPV value 1");
            connection.send("setoption name UCI_LimitStrength value true");
            // The rating is a bounded integer, so the command holds nothing else.
            connection.send("setoption name UCI_Elo value " + rating);
            connection.send("ucinewgame");
            connection.send("isready");
            connection.awaitLine("readyok"::equals, line -> {},
                    StockfishPositionAnalysisService.SETTINGS_TIMEOUT);
            // The FEN comes from a parsed, validated position, so it holds no line breaks.
            connection.send("position fen " + position.fen());
            connection.send("go nodes " + profile.quickNodes());
            String bestMove = connection.awaitLine(line -> line.startsWith("bestmove "), line -> {},
                    StockfishPositionAnalysisService.SEARCH_TIMEOUT);
            String[] parts = bestMove.split(" ");
            // Engine output is untrusted: only a legal move is played.
            return parts.length >= 2 && ExplorerLine.play(position, List.of(parts[1])).isPresent()
                    ? new Result(Status.READY, ExplorerLine.play(position, List.of(parts[1]))
                            .orElseThrow().steps().getFirst().uci())
                    : Result.failed(Status.FAILED);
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
}
