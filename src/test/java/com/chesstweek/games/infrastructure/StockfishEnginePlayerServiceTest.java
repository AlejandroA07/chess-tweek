package com.chesstweek.games.infrastructure;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.random.RandomGenerator;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.EnginePlayer.Status;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.application.EngineProfileStore;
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
    void belowStockfishsOwnRatingsPlaysAtTheLowestSkillWithAShortSearch(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", "bestmove e2e4");

        // 400 plays a random move just over half the time: a draw of 99 percent leaves Stockfish's.
        assertThat(service(directory, engine, PROFILE, fixed(0.99, 0)).move(START, 400).move()).isEqualTo("e2e4");

        assertThat(engine.received())
                .containsSubsequence("setoption name Skill Level value 0", "go depth 1")
                .noneMatch(command -> command.contains("UCI_"));
        // A low draw plays any legal move. Their order varies between runs, so one that is not
        // Stockfish's own move is picked.
        int other = START.legalMoves().indexOf("e2e4") == 19 ? 18 : 19;
        String random = service(directory, engine("Stockfish 19", "bestmove e2e4"), PROFILE, fixed(0.01, other))
                .move(START, 400).move();
        assertThat(random).isEqualTo(START.legalMoves().get(other)).isNotEqualTo("e2e4");
    }

    @Test
    void theShareOfRandomMovesGrowsAsTheRatingFalls() {
        assertThat(StockfishEnginePlayerService.randomMovePercentage(1300)).isBetween(0.5, 1.0);
        assertThat(StockfishEnginePlayerService.randomMovePercentage(1040)).isEqualTo(10);
        assertThat(StockfishEnginePlayerService.randomMovePercentage(400)).isBetween(50.0, 55.0);
        for (int rating = 450; rating <= 1300; rating += 50) {
            assertThat(StockfishEnginePlayerService.randomMovePercentage(rating))
                    .isLessThan(StockfishEnginePlayerService.randomMovePercentage(rating - 50));
        }
    }

    @Test
    void fullStrengthHasNoLimit(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", "bestmove e2e4");

        service(directory, engine, PROFILE).move(START, EnginePlayer.FULL_STRENGTH);

        assertThat(engine.received()).contains("go nodes 880000")
                .noneMatch(command -> command.contains("UCI_") || command.contains("Skill"));
    }

    @Test
    void theRatingsAnOwnerCanChooseGoInSteps() {
        assertThat(EnginePlayer.isStep(400)).isTrue();
        assertThat(EnginePlayer.isStep(3150)).isTrue();
        assertThat(EnginePlayer.isStep(EnginePlayer.FULL_STRENGTH)).isTrue();
        assertThat(EnginePlayer.isStep(350)).isFalse();
        assertThat(EnginePlayer.isStep(1525)).isFalse();
        assertThat(EnginePlayer.isStep(3250)).isFalse();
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
        assertThatThrownBy(() -> player.move(START, 399)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> player.move(START, 3201)).isInstanceOf(IllegalArgumentException.class);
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
        return service(directory, engine, profile, fixed(0.99, 0));
    }

    /** Draws this share of the bound for a double, and this number for an integer. */
    private static RandomGenerator fixed(double share, int number) {
        return new RandomGenerator() {
            @Override
            public long nextLong() {
                throw new UnsupportedOperationException();
            }

            @Override
            public double nextDouble(double bound) {
                return share * bound;
            }

            @Override
            public int nextInt(int bound) {
                return Math.min(number, bound - 1);
            }
        };
    }

    private static StockfishEnginePlayerService service(Path directory, FakeEngineProcess engine,
            EngineProfile profile, RandomGenerator random) throws Exception {
        var access = new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), executable -> engine, Duration.ofMillis(300));
        return new StockfishEnginePlayerService(access, profiles(profile), random);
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
