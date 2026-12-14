package com.chesstweek.gamereview.internal.engine;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.gamereview.EngineStatus;

import static org.assertj.core.api.Assertions.assertThat;

/** One engine at a time, with background work giving way to the owner. */
class StockfishEngineAccessTest {

    private final List<String> launches = Collections.synchronizedList(new ArrayList<>());

    @Test
    void backgroundWorkRunsOnALowPriorityEngine(@TempDir Path directory) throws Exception {
        var access = access(directory);

        var outcome = access.withReadyEngineInBackground(() -> {}, (connection, name) -> name);
        access.withReadyEngine((connection, name) -> name);

        assertThat(outcome.status().state()).isEqualTo(EngineStatus.State.READY);
        assertThat(outcome.value()).isEqualTo("Stockfish 19");
        assertThat(launches).containsExactly("background", "owner");
    }

    @Test
    void theOwnerTakesTheEngineFromBackgroundWorkThatYields(@TempDir Path directory)
            throws Exception {
        var access = access(directory);
        var holding = new CountDownLatch(1);
        var yielded = new CountDownLatch(1);
        var background = new AtomicReference<String>();

        Thread worker = Thread.ofVirtual().start(() -> background.set(
                access.withReadyEngineInBackground(yielded::countDown, (connection, name) -> {
                    holding.countDown();
                    // Ends at its next opportunity once asked to yield.
                    return await(yielded) ? "yielded" : "never asked";
                }).value()));
        assertThat(holding.await(5, TimeUnit.SECONDS)).isTrue();

        var owner = access.withReadyEngine((connection, name) -> "owner");
        worker.join(Duration.ofSeconds(5));

        assertThat(owner.status().state()).isEqualTo(EngineStatus.State.READY);
        assertThat(owner.value()).isEqualTo("owner");
        assertThat(background.get()).isEqualTo("yielded");
        assertThat(access.lastOwnerUse()).isPresent();
    }

    @Test
    void yieldingStopsTheBackgroundSearchAtOnce(@TempDir Path directory) throws Exception {
        var background = new AtomicReference<FakeEngineProcess>();
        EngineProcessLauncher launcher = new EngineProcessLauncher() {
            @Override
            public EngineProcess launch(Path executable) {
                return FakeEngineProcess.stockfish("Stockfish 19");
            }

            @Override
            public EngineProcess launchInBackground(Path executable) {
                background.set(FakeEngineProcess.searchingStockfish("Stockfish 19"));
                return background.get();
            }
        };
        var access = new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), launcher, Duration.ofMillis(300));
        var searching = new CountDownLatch(1);
        var searchResult = new AtomicReference<String>();

        // Like a real search, the background work holds the engine until the engine answers
        // "stop"; so the owner gets the engine only by stopping the search.
        Thread worker = Thread.ofVirtual().start(() ->
                access.withReadyEngineInBackground(() -> {}, (connection, name) -> {
                    connection.send("go infinite");
                    searching.countDown();
                    searchResult.set(connection.awaitLine(
                            line -> line.startsWith("bestmove"), line -> {}, Duration.ofSeconds(5)));
                    return null;
                }));
        assertThat(searching.await(5, TimeUnit.SECONDS)).isTrue();
        var owner = access.withReadyEngine((connection, name) -> "owner");
        worker.join(Duration.ofSeconds(5));

        assertThat(owner.value()).isEqualTo("owner");
        assertThat(background.get().received()).contains("go infinite", "stop");
        assertThat(searchResult.get()).isEqualTo("bestmove e2e4");
    }

    @Test
    void backgroundWorkNeverTakesAnEngineInUse(@TempDir Path directory) throws Exception {
        var access = access(directory);
        var background = new AtomicReference<EngineStatus.State>();

        access.withReadyEngine((connection, name) -> {
            Thread worker = Thread.ofVirtual().start(() -> background.set(
                    access.withReadyEngineInBackground(() -> {}, (c, n) -> "ran").status().state()));
            try {
                worker.join();
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
            return null;
        });

        assertThat(background.get()).isEqualTo(EngineStatus.State.BUSY);
        assertThat(launches).containsExactly("owner");
    }

    @Test
    void anotherOwnerOperationStillFindsTheEngineBusy(@TempDir Path directory) throws Exception {
        var access = access(directory);
        var second = new AtomicReference<EngineStatus.State>();

        access.withReadyEngine((connection, name) -> {
            Thread worker = Thread.ofVirtual().start(() -> second.set(
                    access.withReadyEngine((c, n) -> "ran").status().state()));
            try {
                worker.join();
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
            return null;
        });

        assertThat(second.get()).isEqualTo(EngineStatus.State.BUSY);
    }

    @Test
    void theOwnerHasNotUsedTheEngineUntilAnOperationRuns(@TempDir Path directory) throws Exception {
        var access = access(directory);
        access.withReadyEngineInBackground(() -> {}, (connection, name) -> name);

        assertThat(access.lastOwnerUse()).isEmpty();
    }

    @Test
    void backgroundEnginesStartThroughNiceWithoutAShell() {
        Path stockfish = Path.of("/opt/homebrew/bin/stockfish");

        assertThat(NativeEngineProcessLauncher.backgroundCommand(stockfish, true))
                .containsExactly("/usr/bin/nice", "-n", "10", "/opt/homebrew/bin/stockfish");
        assertThat(NativeEngineProcessLauncher.backgroundCommand(stockfish, false))
                .containsExactly("/opt/homebrew/bin/stockfish");
    }

    private StockfishEngineAccess access(Path directory) throws IOException {
        EngineProcessLauncher launcher = new EngineProcessLauncher() {
            @Override
            public EngineProcess launch(Path executable) {
                launches.add("owner");
                return FakeEngineProcess.stockfish("Stockfish 19");
            }

            @Override
            public EngineProcess launchInBackground(Path executable) {
                launches.add("background");
                return FakeEngineProcess.stockfish("Stockfish 19");
            }
        };
        return new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), launcher, Duration.ofMillis(300));
    }

    private static boolean await(CountDownLatch latch) {
        try {
            return latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
