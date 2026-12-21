package com.chesstweek.puzzles.application;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.chesstweek.puzzles.application.PuzzleCorpusStore.ImportRow;

/**
 * Downloads a Puzzle corpus snapshot with resume, closes a stalled connection, and checks the
 * complete file before the import reads it. Moved from {@link PuzzleCorpusService}.
 */
final class CorpusDownload {

    private static final Logger LOGGER = LoggerFactory.getLogger(CorpusDownload.class);
    private static final long PROGRESS_INTERVAL_MS = 1_000;

    private final PuzzleCorpusStore store;
    private final CorpusSource source;
    private final CorpusFiles files;
    private final long stallMillis;
    private final Clock clock;

    CorpusDownload(
            PuzzleCorpusStore store,
            CorpusSource source,
            CorpusFiles files,
            long stallMillis,
            Clock clock) {
        this.store = store;
        this.source = source;
        this.files = files;
        this.stallMillis = stallMillis;
        this.clock = clock;
    }

    void download(ActiveImport running, ImportRow row) throws ImportStop {
        long started = System.nanoTime();
        Path part = files.partFile(row.id());
        Path complete = files.sourceFile(row.id());
        files.prepareDirectory();
        if (CorpusFiles.existingBytes(complete) != row.sourceBytes()) {
            long offset = CorpusFiles.existingBytes(part);
            if (offset > row.sourceBytes()) {
                CorpusFiles.deleteQuietly(part);
                offset = 0;
            }
            if (offset < row.sourceBytes()) {
                transfer(running, row, part, offset);
            }
            try {
                Files.move(part, complete, StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException exception) {
                throw new ImportStop("storage_unavailable", false);
            }
        }
        try {
            if (!ZstdInput.test(complete)) {
                throw new ImportStop("source_corrupt", true);
            }
        } catch (IOException exception) {
            throw new ImportStop("source_corrupt", true);
        }
        store.downloaded(row.id(), CorpusFiles.sha256(complete), now());
        LOGGER.info("Puzzle corpus import {} downloaded and verified {} bytes in {} ms",
                row.id(), row.sourceBytes(), elapsedMillis(started));
    }

    private void transfer(ActiveImport running, ImportRow row, Path part, long offset)
            throws ImportStop {
        CorpusSource.RemoteSnapshot expected = new CorpusSource.RemoteSnapshot(
                row.sourceUrl(), row.sourceEtag(), Instant.ofEpochMilli(row.sourceLastModifiedMs()),
                row.snapshotDate(), row.sourceBytes());
        CorpusSource.Download download;
        try {
            download = source.open(expected, offset);
        } catch (CorpusSource.SourceException exception) {
            throw new ImportStop(exception.code(), "source_changed".equals(exception.code()));
        }
        running.body = download.body();
        running.lastRead = System.nanoTime();
        Thread watchdog = Thread.ofVirtual().name("puzzle-corpus-stall-watchdog")
                .start(() -> abortWhenStalled(running));
        long written = download.offset();
        running.downloaded.set(written);
        StandardOpenOption[] options = written == 0
                ? new StandardOpenOption[] {
                    StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING,
                    StandardOpenOption.WRITE}
                : new StandardOpenOption[] {StandardOpenOption.APPEND, StandardOpenOption.WRITE};
        long saved = System.currentTimeMillis();
        try (InputStream body = download.body();
                OutputStream output = Files.newOutputStream(part, options)) {
            byte[] buffer = new byte[256 * 1024];
            int read;
            while ((read = body.read(buffer)) != -1) {
                running.lastRead = System.nanoTime();
                if (running.cancelled.get()) {
                    throw new ImportStop("cancelled", false);
                }
                if (written + read > row.sourceBytes()) {
                    throw new ImportStop("source_changed", true);
                }
                output.write(buffer, 0, read);
                written += read;
                running.downloaded.set(written);
                if (System.currentTimeMillis() - saved >= PROGRESS_INTERVAL_MS) {
                    store.recordDownload(row.id(), written, now());
                    files.requireMinimumSpace();
                    saved = System.currentTimeMillis();
                }
            }
        } catch (IOException exception) {
            store.recordDownload(row.id(), Math.min(written, row.sourceBytes()), now());
            throw new ImportStop(running.cancelled.get() ? "cancelled" : "download_failed", false);
        } finally {
            running.body = null;
            watchdog.interrupt();
        }
        store.recordDownload(row.id(), written, now());
        if (running.cancelled.get()) {
            throw new ImportStop("cancelled", false);
        }
        if (written != row.sourceBytes()) {
            throw new ImportStop("download_incomplete", false);
        }
    }

    /** Closes a response body that delivers no bytes for the stall period; the read then fails. */
    private void abortWhenStalled(ActiveImport running) {
        try {
            while (running.body != null) {
                Thread.sleep(Math.min(1_000, stallMillis));
                InputStream body = running.body;
                if (body != null && TimeUnit.NANOSECONDS.toMillis(
                        System.nanoTime() - running.lastRead) >= stallMillis) {
                    LOGGER.info("Puzzle corpus download stalled; closing the connection");
                    body.close();
                    return;
                }
            }
        } catch (InterruptedException | IOException ignored) {
            // The download finished or failed on its own.
        }
    }

    private long now() {
        return clock.millis();
    }

    private static long elapsedMillis(long startedNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }
}
