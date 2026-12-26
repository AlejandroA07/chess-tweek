package com.chesstweek.games.infrastructure;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

import com.chesstweek.games.api.BrowserEngine;

/** A page that asks for commands and answers them from a script, as the app's page does. */
final class FakeEnginePage implements AutoCloseable {

    static final String ENGINE = "Stockfish 19 Lite WASM";

    private final BrowserEngine engine;
    private final Function<String, List<String>> responder;
    private final String page = UUID.randomUUID().toString();
    private final List<String> received = new ArrayList<>();
    private final Thread thread;
    private volatile boolean closed;

    FakeEnginePage(BrowserEngineRelay relay, Function<String, List<String>> responder) throws InterruptedException {
        this.engine = relay;
        this.responder = responder;
        this.thread = Thread.ofVirtual().start(this::serve);
        while (!relay.present()) {
            Thread.sleep(1);
        }
    }

    /** Answers the handshake, and each search with the given best move. */
    static Function<String, List<String>> stockfish(String bestMove) {
        return command -> {
            if (command.equals("uci")) {
                return List.of("id name " + ENGINE, "uciok");
            }
            if (command.equals("isready")) {
                return List.of("readyok");
            }
            return command.startsWith("go ")
                    ? List.of("info depth 9 multipv 1 score cp 20 wdl 60 900 40 nodes 200000 pv " + bestMove,
                            "bestmove " + bestMove)
                    : List.of();
        };
    }

    synchronized List<String> received() {
        return List.copyOf(received);
    }

    private void serve() {
        String task = null;
        while (!closed) {
            BrowserEngine.Work work = engine.next(page, task);
            if (work.replaced() || closed) {
                return;
            }
            task = work.task();
            for (String command : work.commands()) {
                synchronized (this) {
                    received.add(command);
                }
                List<String> lines = responder.apply(command);
                if (!lines.isEmpty()) {
                    engine.report(page, task, lines);
                }
            }
        }
    }

    @Override
    public void close() {
        closed = true;
        thread.interrupt();
    }
}
