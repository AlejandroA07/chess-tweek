package com.chesstweek.puzzles.application;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.ImportRow;

/**
 * Reads a downloaded Puzzle corpus snapshot and applies it in chunks with a durable cursor, so an
 * interrupted import resumes without duplicates. Moved from {@link PuzzleCorpusService}.
 */
final class CorpusRecordImport {

    private static final Logger LOGGER = LoggerFactory.getLogger(CorpusRecordImport.class);
    private static final long MAX_RECORDS = 20_000_000;
    static final long MAX_DECOMPRESSED_BYTES = 20 * PuzzleCorpusService.GIB;

    private final PuzzleCorpusStore store;
    private final CorpusFiles files;
    private final int chunkRecords;
    private final long maximumRejectedRecords;
    private final Clock clock;

    CorpusRecordImport(
            PuzzleCorpusStore store,
            CorpusFiles files,
            int chunkRecords,
            long maximumRejectedRecords,
            Clock clock) {
        this.store = store;
        this.files = files;
        this.chunkRecords = chunkRecords;
        this.maximumRejectedRecords = maximumRejectedRecords;
        this.clock = clock;
    }

    void importRecords(ActiveImport running, ImportRow row) throws ImportStop {
        long started = System.nanoTime();
        Path complete = files.sourceFile(row.id());
        if (CorpusFiles.existingBytes(complete) != row.sourceBytes()) {
            throw new ImportStop("source_missing", true);
        }
        if (!CorpusFiles.sha256(complete).equals(row.downloadChecksum())) {
            throw new ImportStop("checksum_mismatch", true);
        }
        // The starter pack is small, so it needs no more than the space every chunk checks for.
        if (!PuzzleCorpus.STARTER_VERSION.equals(row.importerVersion()) && !files.enoughSpace(0)) {
            throw new ImportStop("insufficient_disk", false);
        }
        long processed = row.processedRecords();
        List<String> pending = new ArrayList<>(chunkRecords);
        long pendingStart = processed;
        try (InputStream input = new BufferedInputStream(
                ZstdInput.open(complete, running.consumed), 1 << 20)) {
            BoundedLineReader lines = new BoundedLineReader(
                    input, MAX_DECOMPRESSED_BYTES, LichessPuzzleRecords.MAX_RECORD_BYTES);
            if (!LichessPuzzleRecords.HEADER.equals(lines.next())) {
                throw new ImportStop("invalid_header", true);
            }
            for (long skipped = 0; skipped < processed; skipped++) {
                if (lines.next() == null) {
                    throw new ImportStop("source_changed", true);
                }
            }
            String line;
            while ((line = lines.next()) != null) {
                if (pendingStart + pending.size() >= MAX_RECORDS) {
                    throw new ImportStop("snapshot_too_large", true);
                }
                pending.add(line);
                if (pending.size() == chunkRecords) {
                    if (running.cancelled.get()) {
                        throw new ImportStop("cancelled", false);
                    }
                    files.requireMinimumSpace();
                    apply(row, pendingStart, pending, false);
                    pendingStart += pending.size();
                    pending.clear();
                }
            }
        } catch (BoundedLineReader.TotalSizeExceeded exception) {
            throw new ImportStop("snapshot_too_large", true);
        } catch (IOException | IllegalArgumentException exception) {
            if (running.cancelled.get()) {
                throw new ImportStop("cancelled", false);
            }
            throw new ImportStop("source_corrupt", true);
        }
        apply(row, pendingStart, pending, true);
        LOGGER.info("Puzzle corpus import {} applied {} records in {} ms",
                row.id(), pendingStart + pending.size(), elapsedMillis(started));
    }

    private void apply(ImportRow row, long processed, List<String> lines, boolean complete)
            throws ImportStop {
        List<PuzzleCorpusStore.Entry> entries = IntStream.range(0, lines.size())
                .parallel()
                .mapToObj(index -> entry(processed + index + 1, lines.get(index), row.filter()))
                .toList();
        store.applyChunk(row.id(), processed, entries, complete, clock.millis());
        ImportRow updated = store.get(row.id()).orElseThrow();
        if (updated.rejectedRecords() > maximumRejectedRecords) {
            throw new ImportStop("too_many_rejected", false);
        }
    }

    private static PuzzleCorpusStore.Entry entry(long recordNumber, String line, PuzzleLibraryFilter filter) {
        try {
            LichessPuzzleRecords.Candidate candidate = LichessPuzzleRecords.parse(line);
            if (!filter.accepts(candidate.rating(), candidate.ratingDeviation(),
                    candidate.popularity(), candidate.playCount())) {
                return new PuzzleCorpusStore.Filtered(recordNumber);
            }
            return new PuzzleCorpusStore.Accepted(recordNumber, LichessPuzzleRecords.validate(candidate));
        } catch (LichessPuzzleRecords.RecordRejected rejected) {
            return new PuzzleCorpusStore.Rejected(
                    recordNumber, LichessPuzzleRecords.externalIdOrNull(line), rejected.reason());
        }
    }

    private static long elapsedMillis(long startedNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }
}
