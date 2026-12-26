package com.chesstweek.games.infrastructure;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.games.api.PositionAnalysis.Status;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

class StockfishPositionAnalysisServiceTest {

    private static final EngineProfile PROFILE = new EngineProfile(
            7, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
            880_000, 3_540_000, Instant.parse("2026-11-14T09:00:00Z"));
    private static final ExplorerPosition BLACK_TO_MOVE = ExplorerPosition.parse(
            "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2").orElseThrow();

    @Test
    void searchesThePositionWithTheDeepBudgetAndOneLine(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> List.of(
                "info depth 20 multipv 1 score cp 30 wdl 100 800 100 nodes 3540000 pv g8f6 e2e3 c7c5 c2c3 b8c6 b1d2 e7e6 g1f3",
                "bestmove g8f6"));

        PositionAnalysis.Result result = service(directory, engine, PROFILE).bestLine(BLACK_TO_MOVE);

        assertThat(result.status()).isEqualTo(Status.READY);
        assertThat(result.moves()).containsExactly("g8f6", "e2e3", "c7c5", "c2c3", "b8c6", "b1d2");
        assertThat(result.centipawns()).isEqualTo(-30);
        assertThat(result.mate()).isNull();
        // Black's 50% is White's 50%.
        assertThat(result.whiteExpected()).isEqualTo(1000);
        assertThat(engine.received()).containsSubsequence(
                "setoption name Threads value 2",
                "setoption name Hash value 256",
                "setoption name MultiPV value 1",
                "position fen " + BLACK_TO_MOVE.fen(),
                "go nodes 3540000");
        assertThat(engine.stopped()).isTrue();
    }

    @Test
    void theQuickDepthUsesTheQuickBudget(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> List.of(
                "info depth 18 multipv 1 score cp 30 wdl 100 800 100 nodes 880000 pv g8f6 e2e3",
                "bestmove g8f6"));

        PositionAnalysis.Result result = service(directory, engine, PROFILE)
                .bestLine(BLACK_TO_MOVE, com.chesstweek.games.api.MoveJudge.Depth.QUICK);

        assertThat(result.moves()).containsExactly("g8f6", "e2e3");
        assertThat(engine.received()).contains("go nodes 880000").doesNotContain("go nodes 3540000");
    }

    @Test
    void givesAMateFromWhitesSide(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> List.of(
                "info depth 20 multipv 1 score mate 3 wdl 1000 0 0 nodes 10 pv g8f6",
                "bestmove g8f6"));

        PositionAnalysis.Result result = service(directory, engine, PROFILE).bestLine(BLACK_TO_MOVE);

        assertThat(result.mate()).isEqualTo(-3);
        // Black mates: White's expected score is a loss.
        assertThat(result.whiteExpected()).isZero();
        assertThat(result.centipawns()).isNull();
    }

    @Test
    void reportsAMissingOrOutdatedProfileAndAFailedSearch(@TempDir Path directory) throws Exception {
        var noLine = engine("Stockfish 19", position -> List.of("bestmove (none)"));

        assertThat(service(directory, noLine, null).bestLine(BLACK_TO_MOVE).status()).isEqualTo(Status.NO_PROFILE);
        assertThat(service(directory, engine("Stockfish 20", position -> List.of()), PROFILE)
                .bestLine(BLACK_TO_MOVE).status()).isEqualTo(Status.PROFILE_OUTDATED);
        assertThat(service(directory, noLine, PROFILE).bestLine(BLACK_TO_MOVE).status()).isEqualTo(Status.FAILED);
    }

    @Test
    void reportsAMissingEngine(@TempDir Path directory) {
        var access = new StockfishEngineAccess(
                new StockfishLocator(null, directory.resolve("bin/stockfish"), directory.resolve("Cellar/stockfish")),
                executable -> {
                    throw new AssertionError("must not launch");
                },
                Duration.ofMillis(300));

        assertThat(new StockfishPositionAnalysisService(access, profiles(PROFILE)).bestLine(BLACK_TO_MOVE).status())
                .isEqualTo(Status.ENGINE_UNAVAILABLE);
    }

    private static StockfishPositionAnalysisService service(
            Path directory, FakeEngineProcess engine, EngineProfile profile) throws Exception {
        var access = new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), executable -> engine, Duration.ofMillis(300));
        return new StockfishPositionAnalysisService(access, profiles(profile));
    }

    private static EngineProfileStore profiles(EngineProfile profile) {
        return new EngineProfileStore() {
            @Override
            public EngineProfile save(EngineProfile saved) {
                throw new AssertionError("not saved");
            }

            @Override
            public Optional<EngineProfile> latest() {
                return Optional.ofNullable(profile);
            }

            @Override
            public Optional<EngineProfile> latestOfBrowser() {
                return Optional.empty();
            }
        };
    }

    private static FakeEngineProcess engine(String name, Function<String, List<String>> search) {
        String[] position = new String[1];
        return new FakeEngineProcess(command -> {
            if (command.equals("uci")) {
                return List.of("id name " + name, "uciok");
            }
            if (command.equals("isready")) {
                return List.of("readyok");
            }
            if (command.startsWith("position ")) {
                position[0] = command;
                return List.of();
            }
            if (command.startsWith("go ")) {
                return search.apply(position[0]);
            }
            return List.of();
        });
    }
}
