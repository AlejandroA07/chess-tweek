package com.chesstweek.games.infrastructure;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Function;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.EngineStatus;

/**
 * The only way to run Stockfish. Locates the binary, allows one engine operation at a time,
 * completes the bounded UCI handshake, runs the task, and always stops the process. When the Mac's
 * Stockfish is missing or fails its handshake, the engine in an open page of the app does the task
 * instead (docs/specs/browser-stockfish.md).
 */
@Component
class StockfishEngineAccess {

    private static final Pattern STOCKFISH_NAME =
            Pattern.compile("Stockfish [A-Za-z0-9 ._+-]{1,48}");
    private static final Duration DEFAULT_HANDSHAKE_TIMEOUT = Duration.ofSeconds(5);
    /** The page loads its engine first. */
    private static final Duration BROWSER_HANDSHAKE_TIMEOUT = Duration.ofSeconds(20);
    /** How long a Stockfish that failed is left alone while the page's engine stands in for it. */
    private static final Duration RETRY_AFTER = Duration.ofMinutes(5);

    private final StockfishLocator locator;
    private final EngineProcessLauncher launcher;
    private final BrowserEngineRelay browser;
    private final Duration handshakeTimeout;
    private final ReentrantLock engineLock = new ReentrantLock();
    private volatile CheckedEngine lastCheck;

    @Autowired
    StockfishEngineAccess(StockfishLocator locator, EngineProcessLauncher launcher, BrowserEngineRelay browser) {
        this(locator, launcher, browser, DEFAULT_HANDSHAKE_TIMEOUT);
    }

    /** Without a page to stand in. */
    StockfishEngineAccess(
            StockfishLocator locator, EngineProcessLauncher launcher, Duration handshakeTimeout) {
        this(locator, launcher, new BrowserEngineRelay(), handshakeTimeout);
    }

    StockfishEngineAccess(
            StockfishLocator locator,
            EngineProcessLauncher launcher,
            BrowserEngineRelay browser,
            Duration handshakeTimeout) {
        this.locator = locator;
        this.launcher = launcher;
        this.browser = browser;
        this.handshakeTimeout = handshakeTimeout;
    }

    /** Whether the next task goes to the engine in an open page, as the Mac's own does not work. */
    boolean browserStandsIn() {
        return failed(locator.locate()) && browser.present();
    }

    /**
     * As {@link #browserStandsIn}, for a task no benchmark was made for: a Stockfish that was found
     * but is not known to work is tested first, so a broken one does not ask for a benchmark.
     */
    boolean browserStandsInAfterTest() {
        if (browser.present() && status().state() != EngineStatus.State.READY && !browserStandsIn()) {
            checkNative();
        }
        return browserStandsIn();
    }

    /** Missing, or it failed its last handshake a short while ago. */
    private boolean failed(StockfishLocator.Location location) {
        CheckedEngine checked = lastCheck;
        return !location.usable()
                || (checked != null
                        && checked.executable().equals(location.executable())
                        && checked.status().state() != EngineStatus.State.READY
                        && System.nanoTime() - checked.atNanos() < RETRY_AFTER.toNanos());
    }

    /** The located binary with the last handshake result for it, without starting anything. */
    EngineStatus status() {
        StockfishLocator.Location location = locator.locate();
        if (!location.usable()) {
            return new EngineStatus(location.state(), display(location.displayed()), null);
        }
        CheckedEngine checked = lastCheck;
        if (checked != null && checked.executable().equals(location.executable())) {
            return checked.status();
        }
        return new EngineStatus(EngineStatus.State.NOT_CHECKED, display(location.displayed()), null);
    }

    /**
     * Runs {@code task} on a ready Stockfish. The result carries the handshake status; the task
     * value is present only when the status is {@link EngineStatus.State#READY} and the task
     * completed. While another operation holds the engine, the status is
     * {@link EngineStatus.State#BUSY}.
     */
    <T> Outcome<T> withReadyEngine(EngineTask<T> task) {
        return locked(location -> {
            if (failed(location) && browser.present()) {
                return runInBrowser(location, task);
            }
            Outcome<T> outcome = run(location, task);
            return outcome.status().state() != EngineStatus.State.READY && browser.present()
                    ? runInBrowser(location, task)
                    : outcome;
        });
    }

    /** Tests the Mac's own Stockfish, whatever could stand in for it. */
    EngineStatus checkNative() {
        return locked(location -> run(location, (connection, name) -> Boolean.TRUE)).status();
    }

    private <T> Outcome<T> locked(Function<StockfishLocator.Location, Outcome<T>> operation) {
        StockfishLocator.Location location = locator.locate();
        if (!engineLock.tryLock()) {
            return Outcome.unavailable(new EngineStatus(
                    EngineStatus.State.BUSY, display(location.displayed()), null));
        }
        try {
            return operation.apply(location);
        } finally {
            engineLock.unlock();
        }
    }

    /** Runs the task in the open page; its failure to answer is reported as the engine's. */
    private <T> Outcome<T> runInBrowser(StockfishLocator.Location location, EngineTask<T> task) {
        EngineStatus unavailable = new EngineStatus(
                EngineStatus.State.NOT_RESPONDING, display(location.displayed()), null);
        EngineProcess process;
        try {
            process = browser.launch();
        } catch (IOException exception) {
            return Outcome.unavailable(unavailable);
        }
        try (var connection = new UciConnection(process)) {
            String name = handshake(connection, BROWSER_HANDSHAKE_TIMEOUT);
            if (name == null || !EngineProfile.isBrowserEngine(name)) {
                return Outcome.unavailable(unavailable);
            }
            var ready = new EngineStatus(EngineStatus.State.READY, null, name);
            try {
                return new Outcome<>(ready, task.run(connection, name));
            } catch (UciConnection.UciException exception) {
                return new Outcome<>(ready, null);
            }
        } catch (UciConnection.UciException exception) {
            return Outcome.unavailable(unavailable);
        }
    }

    /** Runs the task on a newly launched engine; the caller holds the engine lock. */
    private <T> Outcome<T> run(
            StockfishLocator.Location location, EngineTask<T> task) {
        String displayed = display(location.displayed());
        if (!location.usable()) {
            return Outcome.unavailable(new EngineStatus(location.state(), displayed, null));
        }
        EngineProcess process;
        try {
            process = launcher.launch(location.executable());
        } catch (IOException exception) {
            return remember(location, Outcome.unavailable(
                    new EngineStatus(EngineStatus.State.NOT_EXECUTABLE, displayed, null)));
        }
        try (var connection = new UciConnection(process)) {
            String name = handshake(connection, handshakeTimeout);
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

    private static String handshake(UciConnection connection, Duration timeout) throws UciConnection.UciException {
        var name = new String[1];
        connection.send("uci");
        connection.awaitLine("uciok"::equals, line -> {
            if (line.startsWith("id name ")) {
                name[0] = line.substring("id name ".length()).strip();
            }
        }, timeout);
        if (name[0] == null || !STOCKFISH_NAME.matcher(name[0]).matches()) {
            return null;
        }
        connection.send("isready");
        connection.awaitLine("readyok"::equals, line -> {}, timeout);
        return name[0];
    }

    private <T> Outcome<T> remember(StockfishLocator.Location location, Outcome<T> outcome) {
        lastCheck = new CheckedEngine(location.executable(), outcome.status(), System.nanoTime());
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

    private record CheckedEngine(Path executable, EngineStatus status, long atNanos) {}
}
