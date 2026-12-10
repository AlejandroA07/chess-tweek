package com.chesstweek.gamereview.internal.engine;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Starts the binary directly, without a shell or arguments, discarding its error stream.
 * Background work runs it through the system's fixed {@code nice} binary at a lower priority,
 * still without a shell; without that binary it starts at normal priority.
 */
final class NativeEngineProcessLauncher implements EngineProcessLauncher {

    static final Path NICE = Path.of("/usr/bin/nice");
    static final String BACKGROUND_NICENESS = "10";

    @Override
    public EngineProcess launch(Path executable) throws IOException {
        return start(List.of(executable.toString()));
    }

    @Override
    public EngineProcess launchInBackground(Path executable) throws IOException {
        return start(backgroundCommand(executable, Files.isExecutable(NICE)));
    }

    static List<String> backgroundCommand(Path executable, boolean niceAvailable) {
        return niceAvailable
                ? List.of(NICE.toString(), "-n", BACKGROUND_NICENESS, executable.toString())
                : List.of(executable.toString());
    }

    private static EngineProcess start(List<String> command) throws IOException {
        Process process = new ProcessBuilder(command)
                .redirectError(ProcessBuilder.Redirect.DISCARD)
                .start();
        return new NativeProcess(process);
    }

    private record NativeProcess(Process process) implements EngineProcess {

        @Override
        public OutputStream input() {
            return process.getOutputStream();
        }

        @Override
        public InputStream output() {
            return process.getInputStream();
        }

        @Override
        public void stop(Duration timeout) {
            try {
                if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                    process.destroyForcibly();
                    process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS);
                }
            } catch (InterruptedException exception) {
                process.destroyForcibly();
                Thread.currentThread().interrupt();
            }
        }
    }
}
