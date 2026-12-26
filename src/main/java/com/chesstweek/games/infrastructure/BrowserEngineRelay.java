package com.chesstweek.games.infrastructure;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.games.api.BrowserEngine;

/**
 * Carries UCI text between the app and the engine in an open page, so the rest of the app uses it
 * as it uses a native process. The page's requests come and go; a page counts as present while it
 * waits for commands and for a moment after. All state is guarded by this object's monitor.
 */
@Component
class BrowserEngineRelay implements BrowserEngine {

    private static final Duration WAIT = Duration.ofSeconds(10);
    private static final Duration PRESENCE = Duration.ofSeconds(4);
    /** Far more than a search prints before the app reads it; reaching it ends the task. */
    private static final int MAX_WAITING_LINES = 8_192;

    private final Duration wait;
    private final Duration presence;
    private String page;
    private int waiting;
    private long lastSeen;
    private Task task;

    @Autowired
    BrowserEngineRelay() {
        this(WAIT, PRESENCE);
    }

    BrowserEngineRelay(Duration wait, Duration presence) {
        this.wait = wait;
        this.presence = presence;
    }

    /** Whether a page is there to run the engine. */
    synchronized boolean present() {
        return page != null && (waiting > 0 || System.nanoTime() - lastSeen < presence.toNanos());
    }

    /** Starts a task on the present page; the caller holds the engine lock, so none is running. */
    synchronized EngineProcess launch() throws IOException {
        if (!present()) {
            throw new IOException("No page is open");
        }
        task = new Task();
        notifyAll();
        return task;
    }

    @Override
    public synchronized Work next(String asking, String running) {
        if (!asking.equals(page)) {
            // The engine of the earlier page is out of reach, and its task with it.
            page = asking;
            waiting = 0;
            endTask();
            notifyAll();
        }
        long deadline = System.nanoTime() + wait.toNanos();
        waiting++;
        try {
            while (true) {
                if (!asking.equals(page)) {
                    return new Work(null, List.of(), true);
                }
                String current = task == null ? null : task.id;
                boolean changed = current == null ? running != null : !current.equals(running);
                long remaining = (deadline - System.nanoTime()) / 1_000_000;
                if (changed || (task != null && !task.commands.isEmpty()) || remaining <= 0) {
                    return new Work(current, task == null ? List.of() : task.takeCommands(), false);
                }
                wait(remaining);
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return new Work(running, List.of(), false);
        } finally {
            if (asking.equals(page)) {
                waiting = Math.max(0, waiting - 1);
                lastSeen = System.nanoTime();
            }
        }
    }

    @Override
    public synchronized boolean report(String reporting, String taskId, List<String> lines) {
        if (!reporting.equals(page) || task == null || !task.id.equals(taskId)) {
            return false;
        }
        lastSeen = System.nanoTime();
        if (task.output.size() + lines.size() > MAX_WAITING_LINES) {
            endTask();
            return false;
        }
        for (String line : lines) {
            task.output.add((line + "\n").getBytes(StandardCharsets.US_ASCII));
        }
        notifyAll();
        return true;
    }

    private synchronized void endTask() {
        if (task != null) {
            task.ended = true;
            task = null;
        }
        notifyAll();
    }

    /** One engine run in the page, from its launch to its stop. */
    private final class Task implements EngineProcess {

        private final String id = UUID.randomUUID().toString();
        private final List<String> commands = new ArrayList<>();
        private final Queue<byte[]> output = new ArrayDeque<>();
        private boolean ended;

        private List<String> takeCommands() {
            List<String> taken = List.copyOf(commands);
            commands.clear();
            return taken;
        }

        @Override
        public OutputStream input() {
            return new CommandStream(this);
        }

        @Override
        public InputStream output() {
            return new OutputReader(this);
        }

        @Override
        public void stop(Duration timeout) {
            synchronized (BrowserEngineRelay.this) {
                ended = true;
                if (task == this) {
                    endTask();
                }
            }
        }

        private void command(String line) throws IOException {
            synchronized (BrowserEngineRelay.this) {
                if (ended) {
                    throw new IOException("The page's engine has stopped");
                }
                commands.add(line);
                BrowserEngineRelay.this.notifyAll();
            }
        }

        /** The next line, or null once the task has ended or its page is gone. */
        private byte[] awaitOutput() throws IOException {
            synchronized (BrowserEngineRelay.this) {
                try {
                    while (output.isEmpty()) {
                        if (ended || !present()) {
                            return null;
                        }
                        BrowserEngineRelay.this.wait(Math.max(1, presence.toMillis() / 4));
                    }
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Interrupted", exception);
                }
                return output.remove();
            }
        }
    }

    /** Collects bytes into command lines. */
    private static final class CommandStream extends OutputStream {

        private final Task task;
        private final ByteArrayOutputStream line = new ByteArrayOutputStream();

        CommandStream(Task task) {
            this.task = task;
        }

        @Override
        public void write(int value) throws IOException {
            if (value != '\n') {
                line.write(value);
                return;
            }
            String command = line.toString(StandardCharsets.US_ASCII);
            line.reset();
            task.command(command);
        }
    }

    private static final class OutputReader extends InputStream {

        private final Task task;
        private byte[] line = new byte[0];
        private int position;

        OutputReader(Task task) {
            this.task = task;
        }

        @Override
        public int read() throws IOException {
            if (position == line.length) {
                byte[] next = task.awaitOutput();
                if (next == null) {
                    return -1;
                }
                line = next;
                position = 0;
            }
            return line[position++];
        }
    }
}
