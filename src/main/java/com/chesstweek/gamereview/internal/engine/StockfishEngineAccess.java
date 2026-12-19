package com.chesstweek.gamereview.internal.engine;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.gamereview.EngineStatus;

/**
 * The only way to run Stockfish. Locates the binary, allows one engine operation at a time,
 * completes the bounded UCI handshake, runs the task, and always stops the process.
 *
 * <p>Background work gives way to the owner: when an owner operation finds the engine held by
 * background work, it asks that work to yield, tells the engine to end its current search,
 * and waits up to {@link #YIELD_WAIT} for the engine. Background work only ever takes a free engine. The time of the last owner operation
 * is kept so background work can stay away while the owner is using the engine.
 */
@Component
class StockfishEngineAccess {

    private static final Pattern STOCKFISH_NAME =
            Pattern.compile("Stockfish [A-Za-z0-9 ._+-]{1,48}");
    private static final Duration DEFAULT_HANDSHAKE_TIMEOUT = Duration.ofSeconds(5);
    /** Time for yielding work to end once its current search was told to stop. */
    static final Duration YIELD_WAIT = Duration.ofSeconds(20);

    private final StockfishLocator locator;
    private final EngineProcessLauncher launcher;
    private final Duration handshakeTimeout;
    private final ReentrantLock engineLock = new ReentrantLock();
    private volatile CheckedEngine lastCheck;
    /**
     * How to ask background work to yield: published before it takes the engine, so an owner
     * operation never misses it, and cleared when it gives the engine back; null otherwise.
     */
    private volatile Runnable backgroundYield;
    /** The engine background work is using, so its search can be stopped; null otherwise. */
    private volatile UciConnection backgroundConnection;
    private volatile Instant lastOwnerUse;

    @Autowired
    StockfishEngineAccess(StockfishLocator locator, EngineProcessLauncher launcher) {
        this(locator, launcher, DEFAULT_HANDSHAKE_TIMEOUT);
    }

    StockfishEngineAccess(
            StockfishLocator locator, EngineProcessLauncher launcher, Duration handshakeTimeout) {
        this.locator = locator;
        this.launcher = launcher;
        this.handshakeTimeout = handshakeTimeout;
    }

    /** The located binary with the last handshake result for it, without starting anything. */
    EngineStatus status() {
        StockfishLocator.Location location = locator.locate();
        if (!location.usable()) {
            return new EngineStatus(location.state(), display(location.displayed()), null);
        }
        CheckedEngine checked = lastCheck;
        if (checked != null && checked.executable().equals(location.executable())) {
            // The same program may have been checked under another name, such as a chosen file.
            EngineStatus last = checked.status();
            return new EngineStatus(last.state(), display(location.displayed()), last.engineName());
        }
        return new EngineStatus(EngineStatus.State.NOT_CHECKED, display(location.displayed()), null);
    }

    /**
     * Runs {@code task} on a ready Stockfish for the owner. The result carries the handshake
     * status; the task value is present only when the status is
     * {@link EngineStatus.State#READY} and the task completed. Background work holding the
     * engine is asked to yield first.
     */
    <T> Outcome<T> withReadyEngine(EngineTask<T> task) {
        return withReadyEngine(locator.locate(), task);
    }

    /**
     * Completes the handshake with {@code file}, a file the owner names, as an owner operation,
     * whatever the locator would find. The result is remembered for that file, so it shows once
     * the file is chosen.
     */
    EngineStatus checkFile(Path file) {
        return withReadyEngine(StockfishLocator.inspectFile(file), (connection, name) -> Boolean.TRUE)
                .status();
    }

    private <T> Outcome<T> withReadyEngine(StockfishLocator.Location location, EngineTask<T> task) {
        if (!location.usable()) {
            return run(location, task, false);
        }
        lastOwnerUse = Instant.now();
        try {
            if (!acquireForOwner()) {
                return Outcome.unavailable(new EngineStatus(
                        EngineStatus.State.BUSY, display(location.displayed()), null));
            }
            try {
                return run(location, task, false);
            } finally {
                engineLock.unlock();
            }
        } finally {
            lastOwnerUse = Instant.now();
        }
    }

    /**
     * Runs {@code task} as unattended background work, only when the engine is free, on a
     * lower-priority process. {@code yield} is called, from another thread, when the owner needs
     * the engine; the task should then end at its next opportunity.
     */
    <T> Outcome<T> withReadyEngineInBackground(Runnable yield, EngineTask<T> task) {
        StockfishLocator.Location location = locator.locate();
        if (!location.usable()) {
            return run(location, task, true);
        }
        backgroundYield = yield;
        if (!engineLock.tryLock()) {
            backgroundYield = null;
            return Outcome.unavailable(new EngineStatus(
                    EngineStatus.State.BUSY, display(location.displayed()), null));
        }
        try {
            return run(location, task, true);
        } finally {
            backgroundYield = null;
            backgroundConnection = null;
            engineLock.unlock();
        }
    }

    /** When the owner last started or finished an engine operation, if ever. */
    Optional<Instant> lastOwnerUse() {
        return Optional.ofNullable(lastOwnerUse);
    }

    private boolean acquireForOwner() {
        if (engineLock.tryLock()) {
            return true;
        }
        Runnable yield = backgroundYield;
        if (yield == null) {
            return false;
        }
        yield.run();
        UciConnection searching = backgroundConnection;
        if (searching != null) {
            try {
                searching.send("stop");
            } catch (UciConnection.UciException exception) {
                // The engine is already closing; waiting for the lock is enough.
            }
        }
        try {
            return engineLock.tryLock(YIELD_WAIT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    /** Runs the task on a newly launched engine; the caller holds the engine lock if usable. */
    private <T> Outcome<T> run(
            StockfishLocator.Location location, EngineTask<T> task, boolean background) {
        String displayed = display(location.displayed());
        if (!location.usable()) {
            return Outcome.unavailable(new EngineStatus(location.state(), displayed, null));
        }
        EngineProcess process;
        try {
            process = background
                    ? launcher.launchInBackground(location.executable())
                    : launcher.launch(location.executable());
        } catch (IOException exception) {
            return remember(location, Outcome.unavailable(
                    new EngineStatus(EngineStatus.State.NOT_EXECUTABLE, displayed, null)));
        }
        try (var connection = new UciConnection(process)) {
            if (background) {
                backgroundConnection = connection;
            }
            String name = handshake(connection);
            if (name == null) {
                return remember(location, Outcome.unavailable(new EngineStatus(
                        EngineStatus.State.UNSUPPORTED_ENGINE, displayed, null)));
            }
            var ready = new EngineStatus(EngineStatus.State.READY, displayed, name);
            remember(location, Outcome.unavailable(ready));
            try {
                return new Outcome<>(ready, task.run(connection, name));
            } catch (UciConnection.UciException exception) {
                return new Outcome<>(ready, null);
            }
        } catch (UciConnection.UciException exception) {
            return remember(location, Outcome.unavailable(
                    new EngineStatus(EngineStatus.State.NOT_RESPONDING, displayed, null)));
        }
    }

    private String handshake(UciConnection connection) throws UciConnection.UciException {
        var name = new String[1];
        connection.send("uci");
        connection.awaitLine("uciok"::equals, line -> {
            if (line.startsWith("id name ")) {
                name[0] = line.substring("id name ".length()).strip();
            }
        }, handshakeTimeout);
        if (name[0] == null || !STOCKFISH_NAME.matcher(name[0]).matches()) {
            return null;
        }
        connection.send("isready");
        connection.awaitLine("readyok"::equals, line -> {}, handshakeTimeout);
        return name[0];
    }

    private <T> Outcome<T> remember(StockfishLocator.Location location, Outcome<T> outcome) {
        lastCheck = new CheckedEngine(location.executable(), outcome.status());
        return outcome;
    }

    private static String display(Path path) {
        return path == null ? null : path.toString();
    }

    @FunctionalInterface
    interface EngineTask<T> {

        T run(UciConnection connection, String engineName) throws UciConnection.UciException;
    }

    /** {@code value} is null when the engine was unavailable or the task failed. */
    record Outcome<T>(EngineStatus status, T value) {

        static <T> Outcome<T> unavailable(EngineStatus status) {
            return new Outcome<>(status, null);
        }
    }

    private record CheckedEngine(Path executable, EngineStatus status) {}
}
