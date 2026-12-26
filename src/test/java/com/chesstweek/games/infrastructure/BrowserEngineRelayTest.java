package com.chesstweek.games.infrastructure;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import com.chesstweek.games.api.BrowserEngine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Timeout(20)
class BrowserEngineRelayTest {

    private static final String PAGE = UUID.randomUUID().toString();
    private static final String OTHER = UUID.randomUUID().toString();

    private final BrowserEngineRelay relay = new BrowserEngineRelay(Duration.ofMillis(50), Duration.ofMillis(400));

    @Test
    void withoutAPageNothingCanBeLaunched() {
        assertThat(relay.present()).isFalse();
        assertThatThrownBy(relay::launch).isInstanceOf(IOException.class);
    }

    @Test
    void aWaitThatFindsNothingEndsAndKeepsThePagePresent() {
        assertThat(relay.next(PAGE, null)).isEqualTo(new BrowserEngine.Work(null, List.of(), false));
        assertThat(relay.present()).isTrue();
    }

    @Test
    void commandsReachThePageAndItsLinesComeBack() throws Exception {
        relay.next(PAGE, null);
        EngineProcess process = relay.launch();
        process.input().write("uci\nisready\n".getBytes());

        BrowserEngine.Work work = relay.next(PAGE, null);
        assertThat(work.commands()).containsExactly("uci", "isready");
        assertThat(relay.report(PAGE, work.task(), List.of("uciok", "readyok"))).isTrue();
        assertThat(new String(process.output().readNBytes(14))).isEqualTo("uciok\nreadyok\n");

        process.stop(Duration.ZERO);
        assertThat(relay.next(PAGE, work.task()).task()).isNull();
        assertThat(relay.report(PAGE, work.task(), List.of("late"))).isFalse();
        assertThatThrownBy(() -> process.input().write("go\n".getBytes())).isInstanceOf(IOException.class);
    }

    @Test
    void aNewPageReplacesTheOldOneAndEndsItsTask() throws Exception {
        relay.next(PAGE, null);
        EngineProcess process = relay.launch();
        String task = relay.next(PAGE, null).task();

        assertThat(relay.next(OTHER, null).task()).isNull();

        assertThat(process.output().read()).isEqualTo(-1);
        assertThat(relay.report(PAGE, task, List.of("uciok"))).isFalse();
    }

    @Test
    void aWaitingPageIsToldThatItWasReplaced() throws Exception {
        var slow = new BrowserEngineRelay(Duration.ofSeconds(15), Duration.ofSeconds(1));
        var waiting = CompletableFuture.supplyAsync(() -> slow.next(PAGE, null));
        while (!slow.present()) {
            Thread.sleep(1);
        }
        CompletableFuture.runAsync(() -> slow.next(OTHER, null));
        assertThat(waiting.get().replaced()).isTrue();
        CompletableFuture.runAsync(() -> slow.next(PAGE, null));
    }

    @Test
    void aPageThatIsGoneEndsTheTaskSoon() throws Exception {
        relay.next(PAGE, null);
        EngineProcess process = relay.launch();

        assertThat(process.output().read()).isEqualTo(-1);
        assertThat(relay.present()).isFalse();
    }

    @Test
    void anotherPageOrTaskCannotReport() throws Exception {
        relay.next(PAGE, null);
        relay.launch();
        String task = relay.next(PAGE, null).task();

        assertThat(relay.report(OTHER, task, List.of("x"))).isFalse();
        assertThat(relay.report(PAGE, UUID.randomUUID().toString(), List.of("x"))).isFalse();
    }
}
