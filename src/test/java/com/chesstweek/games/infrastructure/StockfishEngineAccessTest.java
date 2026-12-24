package com.chesstweek.games.infrastructure;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.games.api.EngineStatus;

import static org.assertj.core.api.Assertions.assertThat;

/** One engine operation at a time. */
class StockfishEngineAccessTest {

    private final List<String> launches = Collections.synchronizedList(new ArrayList<>());

    @Test
    void anOperationRunsOnAReadyEngine(@TempDir Path directory) throws Exception {
        var access = access(directory);

        var outcome = access.withReadyEngine((connection, name) -> name);

        assertThat(outcome.status().state()).isEqualTo(EngineStatus.State.READY);
        assertThat(outcome.value()).isEqualTo("Stockfish 19");
        assertThat(launches).containsExactly("launched");
    }

    @Test
    void anotherOperationFindsTheEngineBusy(@TempDir Path directory) throws Exception {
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
        assertThat(launches).containsExactly("launched");
    }

    private StockfishEngineAccess access(Path directory) throws IOException {
        EngineProcessLauncher launcher = executable -> {
            launches.add("launched");
            return FakeEngineProcess.stockfish("Stockfish 19");
        };
        return new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), launcher, Duration.ofMillis(300));
    }
}
