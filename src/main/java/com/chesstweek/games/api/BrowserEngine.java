package com.chesstweek.games.api;

import java.util.List;

/**
 * Stockfish running in an open page of the app, which stands in when the Mac's own Stockfish is
 * missing or does not work (docs/specs/browser-stockfish.md). The page asks for commands, runs
 * them in its engine, and reports what the engine printed. One page serves at a time: the newest.
 */
public interface BrowserEngine {

    /** The most lines one report may hold, and the longest line. */
    int MAX_LINES = 256;
    int MAX_LINE_LENGTH = 4_096;

    /**
     * Waits a few seconds for something to do. {@code running} is the task the page's engine is
     * on, or null.
     */
    Work next(String page, String running);

    /** Takes the engine's output for a task; false when the page or the task is no longer current. */
    boolean report(String page, String task, List<String> lines);

    /**
     * {@code task} is null when no engine should run; a task other than the page's own needs a new
     * engine. {@code replaced} means another page serves now, so this one should stop asking.
     */
    record Work(String task, List<String> commands, boolean replaced) {

        public Work {
            commands = List.copyOf(commands);
        }
    }
}
