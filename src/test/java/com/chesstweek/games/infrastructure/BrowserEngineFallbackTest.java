package com.chesstweek.games.infrastructure;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.locks.LockSupport;
import java.util.function.Function;
import java.util.random.RandomGenerator;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.EngineStatus;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

/** When the engine in the page stands in (docs/specs/browser-stockfish.md, rules 1 to 3). */
@Timeout(30)
class BrowserEngineFallbackTest {

    private static final ExplorerPosition START = ExplorerPosition.parse(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();
    private static final EngineProfile NATIVE = new EngineProfile(
            1, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
            880_000, 3_540_000, Instant.parse("2026-11-14T09:00:00Z"));

    private final BrowserEngineRelay relay = new BrowserEngineRelay();
    private final Store store = new Store();
    private int launches;

    @Test
    void aWorkingStockfishIsUsedEvenWithAPageOpen(@TempDir Path directory) throws Exception {
        try (var page = new FakeEnginePage(relay, FakeEnginePage.stockfish("e2e4"))) {
            var access = access(StockfishHealthServiceTest.locator(directory),
                    executable -> FakeEngineProcess.stockfish("Stockfish 19"));

            assertThat(access.<String>withReadyEngine((connection, name) -> name).value()).isEqualTo("Stockfish 19");
            assertThat(access.browserStandsIn()).isFalse();
            assertThat(page.received()).isEmpty();
        }
    }

    @Test
    void thePageStandsInForAMissingStockfish(@TempDir Path directory) throws Exception {
        var access = access(missing(directory), executable -> {
            throw new AssertionError("nothing to launch");
        });
        assertThat(access.browserStandsIn()).isFalse();
        assertThat(access.withReadyEngine((connection, name) -> name).status().state())
                .isEqualTo(EngineStatus.State.NOT_INSTALLED);

        try (var page = new FakeEnginePage(relay, FakeEnginePage.stockfish("e2e4"))) {
            assertThat(access.browserStandsIn()).isTrue();
            assertThat(access.<String>withReadyEngine((connection, name) -> name).value()).isEqualTo(FakeEnginePage.ENGINE);
            assertThat(page.received()).startsWith("uci", "isready");
            // The test in Settings is about the Mac's own Stockfish.
            assertThat(access.checkNative().state()).isEqualTo(EngineStatus.State.NOT_INSTALLED);
        }
    }

    @Test
    void thePageStandsInForAStockfishThatFailsAndItIsNotTriedEachTime(@TempDir Path directory) throws Exception {
        var access = access(StockfishHealthServiceTest.locator(directory), executable -> {
            launches++;
            return new FakeEngineProcess(command -> List.of());
        });
        try (var page = new FakeEnginePage(relay, FakeEnginePage.stockfish("e2e4"))) {
            assertThat(access.<String>withReadyEngine((connection, name) -> name).value()).isEqualTo(FakeEnginePage.ENGINE);
            assertThat(access.<String>withReadyEngine((connection, name) -> name).value()).isEqualTo(FakeEnginePage.ENGINE);
            assertThat(launches).isEqualTo(1);
            assertThat(access.status().state()).isEqualTo(EngineStatus.State.NOT_RESPONDING);
            assertThat(page.received()).isNotEmpty();
        }
    }

    @Test
    void aBrokenStockfishThatWasNeverTestedDoesNotAskForABenchmark(@TempDir Path directory) throws Exception {
        var broken = access(StockfishHealthServiceTest.locator(directory),
                executable -> new FakeEngineProcess(command -> List.of()));
        var working = access(StockfishHealthServiceTest.locator(directory),
                executable -> FakeEngineProcess.stockfish("Stockfish 19"));
        assertThat(new StockfishBenchmarkService(broken, store).canSearch()).isFalse();

        try (var page = new FakeEnginePage(relay, searchingFor2Milliseconds())) {
            assertThat(new StockfishEnginePlayerService(broken, store).move(START, 1500).move()).isEqualTo("e2e4");
            assertThat(new StockfishBenchmarkService(broken, store).canSearch()).isTrue();
            assertThat(page.received()).isNotEmpty();
            // A working one still needs its benchmark.
            assertThat(new StockfishEnginePlayerService(working, store).move(START, 1500).status())
                    .isEqualTo(EnginePlayer.Status.NO_PROFILE);
        }
    }

    @Test
    void aPageThatIsNotStockfishIsNotUsed(@TempDir Path directory) throws Exception {
        var access = access(missing(directory), executable -> {
            throw new AssertionError("nothing to launch");
        });
        try (var page = new FakeEnginePage(relay, command -> List.of("id name Other WASM", "uciok"))) {
            var outcome = access.withReadyEngine((connection, name) -> name);

            assertThat(outcome.status().state()).isEqualTo(EngineStatus.State.NOT_RESPONDING);
            assertThat(outcome.value()).isNull();
            assertThat(page.received()).contains("uci");
        }
    }

    @Test
    void theFirstTaskMeasuresThePagesEngineAndKeepsTheMacsProfile(@TempDir Path directory) throws Exception {
        store.profiles.add(NATIVE);
        var access = access(missing(directory), executable -> {
            throw new AssertionError("nothing to launch");
        });
        var player = new StockfishEnginePlayerService(access, store, RandomGenerator.of("L64X128MixRandom"));
        var benchmark = new StockfishBenchmarkService(access, store);
        try (var page = new FakeEnginePage(relay, searchingFor2Milliseconds())) {
            assertThat(benchmark.canSearch()).isTrue();
            assertThat(benchmark.currentProfile()).isEmpty();

            assertThat(player.move(START, 1500)).isEqualTo(new EnginePlayer.Result(EnginePlayer.Status.READY, "e2e4"));
            assertThat(player.move(START, 1500).move()).isEqualTo("e2e4");

            assertThat(store.profiles).hasSize(2);
            EngineProfile measured = store.latestOfBrowser().orElseThrow();
            assertThat(measured.engineName()).isEqualTo(FakeEnginePage.ENGINE);
            assertThat(measured.threads()).isEqualTo(1);
            assertThat(benchmark.currentProfile()).contains(measured);
            assertThat(page.received()).contains("go nodes " + measured.quickNodes());
        }
        assertThat(store.latest()).contains(NATIVE);
    }

    /** An answer in no time would be a speed no engine has. */
    private static Function<String, List<String>> searchingFor2Milliseconds() {
        var stockfish = FakeEnginePage.stockfish("e2e4");
        return command -> {
            if (command.startsWith("go ")) {
                LockSupport.parkNanos(2_000_000);
            }
            return stockfish.apply(command);
        };
    }

    private StockfishEngineAccess access(StockfishLocator locator, EngineProcessLauncher launcher) {
        return new StockfishEngineAccess(locator, launcher, relay, Duration.ofMillis(300));
    }

    private static StockfishLocator missing(Path directory) throws IOException {
        return new StockfishLocator(null, directory.resolve("bin/none"), directory.resolve("Cellar/none"));
    }

    private static final class Store implements EngineProfileStore {

        private final List<EngineProfile> profiles = new ArrayList<>();

        @Override
        public EngineProfile save(EngineProfile profile) {
            EngineProfile stored = profile.withId(profiles.size() + 1);
            profiles.add(stored);
            return stored;
        }

        @Override
        public Optional<EngineProfile> latest() {
            return newest(false);
        }

        @Override
        public Optional<EngineProfile> latestOfBrowser() {
            return newest(true);
        }

        private Optional<EngineProfile> newest(boolean browser) {
            return profiles.reversed().stream()
                    .filter(profile -> EngineProfile.isBrowserEngine(profile.engineName()) == browser)
                    .findFirst();
        }
    }
}
