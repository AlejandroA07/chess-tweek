package com.chesstweek.puzzles.application;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.chesstweek.puzzles.api.PuzzleCorpus.Preview;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.ImportRow;

/**
 * What a library filter would keep and remove, before it is applied
 * (docs/specs/puzzle-library-filter.md, decisions 3 and 6). It counts from the downloaded snapshot
 * waiting for a choice, else from the stored Puzzles when they include everything the filter
 * accepts, else from the kept snapshot. It writes nothing.
 */
final class LibraryPreview {

    private static final Logger LOGGER = LoggerFactory.getLogger(LibraryPreview.class);
    /** The measured size of one Puzzle with its indexes (issue #238). */
    static final long BYTES_PER_PUZZLE = 440;

    private final PuzzleCorpusStore store;
    private final CorpusFiles files;
    /** Reading a snapshot takes some seconds, so one runs at a time. */
    private final ReentrantLock reading = new ReentrantLock();

    LibraryPreview(PuzzleCorpusStore store, CorpusFiles files) {
        this.store = store;
        this.files = files;
    }

    Preview of(PuzzleLibraryFilter filter) {
        Optional<ImportRow> waiting = store.unfinished().filter(row -> row.downloadChecksum() != null);
        Optional<ImportRow> verified = store.latestVerified();
        PuzzleCorpusStore.StoredCounts stored = store.counts(filter);
        Long puzzles = null;
        if (waiting.isPresent()) {
            puzzles = countFile(waiting.get(), filter);
        } else if (verified.isPresent()) {
            puzzles = verified.get().filter().covers(filter)
                    ? Long.valueOf(stored.accepted()) : countFile(verified.get(), filter);
        }
        long removed = stored.puzzles() - stored.accepted() - stored.keptOutside();
        long other = Math.max(0, store.databaseBytes() - store.reclaimableBytes()
                - BYTES_PER_PUZZLE * stored.puzzles());
        return new Preview(
                puzzles,
                puzzles == null ? null : other + BYTES_PER_PUZZLE * (puzzles + stored.keptOutside()),
                removed, stored.keptOutside(), store.placesReset(filter));
    }

    /** Null when the snapshot is not on this Mac or cannot be read. */
    private @Nullable Long countFile(ImportRow row, PuzzleLibraryFilter filter) {
        Path file = files.sourceFile(row.id());
        if (CorpusFiles.existingBytes(file) != row.sourceBytes()) {
            return null;
        }
        reading.lock();
        try (InputStream input = new BufferedInputStream(ZstdInput.open(file, new AtomicLong()), 1 << 20)) {
            BoundedLineReader lines = new BoundedLineReader(input,
                    CorpusRecordImport.MAX_DECOMPRESSED_BYTES, LichessPuzzleRecords.MAX_RECORD_BYTES);
            if (!LichessPuzzleRecords.HEADER.equals(lines.next())) {
                return null;
            }
            long accepted = 0;
            String line;
            while ((line = lines.next()) != null) {
                if (LichessPuzzleRecords.accepted(line, filter)) {
                    accepted++;
                }
            }
            return accepted;
        } catch (IOException | IllegalArgumentException exception) {
            LOGGER.info("The Puzzle snapshot could not be counted: {}", exception.getClass().getSimpleName());
            return null;
        } finally {
            reading.unlock();
        }
    }
}
