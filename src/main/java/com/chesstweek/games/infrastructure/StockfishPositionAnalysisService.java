package com.chesstweek.games.infrastructure;

import java.time.Duration;
import java.util.List;

import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.EngineStatus;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.games.application.Evaluation;
import com.chesstweek.games.application.Score;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerPosition;

/** One fixed-node Stockfish search of a position, with the benchmarked profile's settings and MultiPV 1. */
@Service
class StockfishPositionAnalysisService implements PositionAnalysis {

    static final Duration SETTINGS_TIMEOUT = EngineTimeouts.SETTINGS;
    static final Duration SEARCH_TIMEOUT = EngineTimeouts.SEARCH;

    private final StockfishEngineAccess engine;
    private final EngineProfileStore profiles;

    StockfishPositionAnalysisService(StockfishEngineAccess engine, EngineProfileStore profiles) {
        this.engine = engine;
        this.profiles = profiles;
    }

    @Override
    public Result bestLine(ExplorerPosition position, MoveJudge.Depth depth) {
        EngineProfile stored;
        try {
            stored = profiles.latest().orElse(null);
        } catch (DataAccessException exception) {
            return Result.failed(Status.FAILED);
        }
        if (stored == null && !engine.browserStandsInAfterTest()) {
            return Result.failed(Status.NO_PROFILE);
        }
        boolean whiteToMove = position.fen().split(" ")[1].equals("w");
        var outcome = engine.withReadyEngine((connection, engineName) -> {
            EngineProfile profile = SearchProfile.of(stored, profiles, connection, engineName);
            if (profile == null) {
                return Result.failed(Status.PROFILE_OUTDATED);
            }
            connection.send("setoption name Threads value " + profile.threads());
            connection.send("setoption name Hash value " + profile.hashMb());
            connection.send("setoption name MultiPV value 1");
            connection.send("setoption name UCI_ShowWDL value true");
            connection.send("ucinewgame");
            connection.send("isready");
            connection.awaitLine("readyok"::equals, line -> {}, SETTINGS_TIMEOUT);
            // The FEN comes from a parsed, validated position, so it holds no line breaks.
            connection.send("position fen " + position.fen());
            connection.send("go nodes " + (depth == MoveJudge.Depth.QUICK ? profile.quickNodes() : profile.deepNodes()));
            var output = new UciSearchOutput();
            String bestMove = connection.awaitLine(
                    line -> line.startsWith("bestmove "), output::accept, SEARCH_TIMEOUT);
            Evaluation evaluation = output.finish(bestMove);
            return evaluation == null ? Result.failed(Status.FAILED) : result(evaluation.best(), whiteToMove);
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

    private static Result result(Evaluation.Line line, boolean whiteToMove) {
        List<String> moves = line.pv().subList(0, Math.min(line.pv().size(), MAX_LINE_MOVES));
        int sign = whiteToMove ? 1 : -1;
        int moverExpected = line.wdl().expectedScore().halfPermille();
        int whiteExpected = whiteToMove ? moverExpected : MoveJudge.EXPECTED_SCORE_MAX - moverExpected;
        return switch (line.score()) {
            case Score.Centipawns centipawns ->
                    new Result(Status.READY, moves, sign * centipawns.value(), null, whiteExpected);
            case Score.Mate mate -> new Result(Status.READY, moves, null, sign * mate.moves(), whiteExpected);
        };
    }
}
