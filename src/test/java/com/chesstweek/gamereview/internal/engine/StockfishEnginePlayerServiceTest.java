package com.chesstweek.gamereview.internal.engine;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.gamereview.EnginePlayer;
import com.chesstweek.gamereview.EnginePlayer.Status;
import com.chesstweek.gamereview.EngineProfile;
import com.chesstweek.gamereview.internal.persistence.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StockfishEnginePlayerServiceTest {

    private static final EngineProfile PROFILE = new EngineProfile(
            7, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
            880_000, 3_540_000, Instant.parse("2026-11-14T09:00:00Z"));
    private static final ExplorerPosition START = ExplorerPosition.parse(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();

    @Test
    void playsOneMoveWithLimitedStrengthAtTheRating(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", "bestmove e2e4 ponder e7e5");

        EnginePlayer.Result result = service(directory, engine, PROFILE).move(START, 1500);

        assertThat(result).isEqualTo(new EnginePlayer.Result(Status.READY, "e2e4"));
        assertThat(engine.received()).containsSubsequence(
                "setoption name Threads value 2",
                "setoption name Hash value 256",
                "setoption name MultiPV value 1",
                "setoption name UCI_LimitStrength value true",
                "setoption name UCI_Elo value 1500",
                "position fen " + START.fen(),
                "go nodes 880000");
        assertThat(engine.stopped()).isTrue();
    }

    @Test
    void neverPlaysAnIllegalOrMissingMove(@TempDir Path directory) throws Exception {
        assertThat(service(directory, engine("Stockfish 19", "bestmove e2e5"), PROFILE).move(START, 1500).status())
                .isEqualTo(Status.FAILED);
        assertThat(service(directory, engine("Stockfish 19", "bestmove (none)"), PROFILE).move(START, 1500).status())
                .isEqualTo(Status.FAILED);
    }

    @Test
    void reportsAMissingOrOutdatedProfileAndRefusesAnOutOfRangeRating(@TempDir Path directory) throws Exception {
        assertThat(service(directory, engine("Stockfish 19", "bestmove e2e4"), null).move(START, 1500).status())
                .isEqualTo(Status.NO_PROFILE);
        assertThat(service(directory, engine("Stockfish 20", "bestmove e2e4"), PROFILE).move(START, 1500).status())
                .isEqualTo(Status.PROFILE_OUTDATED);
        var player = service(directory, engine("Stockfish 19", "bestmove e2e4"), PROFILE);
        assertThatThrownBy(() -> player.move(START, 1319)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> player.move(START, 3191)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void reportsAMissingEngine(@TempDir Path directory) {
        var access = new StockfishEngineAccess(
                new StockfishLocator(null, directory.resolve("bin/stockfish"), directory.resolve("Cellar/stockfish")),
                executable -> {
                    throw new AssertionError("must not launch");
                },
                Duration.ofMillis(300));

        assertThat(new StockfishEnginePlayerService(access, profiles(PROFILE)).move(START, 1500).status())
                .isEqualTo(Status.ENGINE_UNAVAILABLE);
    }

    private static StockfishEnginePlayerService service(
            Path directory, FakeEngineProcess engine, EngineProfile profile) throws Exception {
        var access = new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), executable -> engine, Duration.ofMillis(300));
        return new StockfishEnginePlayerService(access, profiles(profile));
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
        };
    }

    private static FakeEngineProcess engine(String name, String bestMove) {
        return new FakeEngineProcess(command -> {
            if (command.equals("uci")) {
                return List.of("id name " + name, "uciok");
            }
            if (command.equals("isready")) {
                return List.of("readyok");
            }
            if (command.startsWith("go ")) {
                return List.of("info depth 10 score cp 20 pv " + bestMove.split(" ")[1], bestMove);
            }
            return List.of();
        });
    }
}
