package com.chesstweek.puzzles.application;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.chesstweek.puzzles.application.PuzzleImportBatch;

/**
 * Persistence for the full Lichess Puzzle corpus. Each source record is applied idempotently by
 * provider and external ID: new Puzzles are inserted once, existing Puzzles receive the new
 * observation, and immutable position or solution conflicts are rejected and reported.
 */
public interface PuzzleCorpusStore {

    int MAX_STORED_ISSUES = 200;

    ImportRow create(NewImport value);

    Optional<ImportRow> get(long id);

    Optional<ImportRow> unfinished();

    Optional<ImportRow> latestVerified();

    Optional<ImportRow> latest();

    List<ImportRow> verifiedWithSource();

    void recordDownload(long id, long downloadedBytes, long nowMs);

    void downloaded(long id, String checksum, long nowMs);

    /** Moves an import into an active phase, or into paused or failed with a failure code. */
    void transition(long id, String state, String failureCode, long nowMs);

    /** Startup recovery: an import that was active when the application stopped is paused. */
    int markInterrupted(long nowMs);

    void markSourceDeleted(long id);

    List<IssueRow> issues(long importId, int limit);

    long databaseBytes();

    /** The part of the database file that holds no data and that compacting gives back. */
    long reclaimableBytes();

    /**
     * Applies one chunk of consecutive source records and advances the resume cursor in the same
     * transaction, so an interruption either keeps the whole chunk or none of it.
     */
    void applyChunk(
            long importId,
            long expectedProcessed,
            List<Entry> entries,
            boolean complete,
            long nowMs);

    /**
     * Removes one batch of Puzzles that a newer verified snapshot no longer contains, walking
     * the import index by key. A missing Puzzle is retained whenever user work or authored content
     * references it, including any account's attempts or Training List state ({@link #RETAINED}).
     */
    RemovalBatch removeMissing(
            long importId, long afterImportId, long afterPuzzleId, int limit);

    /**
     * Verifies that every accepted record of the snapshot is stored exactly once, then records
     * the auditable snapshot metadata. Throws when the stored corpus disagrees with the counts.
     */
    ImportRow verify(long importId, long nowMs);

    record ImportRow(
            long id,
            String sourceUrl,
            String sourceEtag,
            long sourceLastModifiedMs,
            LocalDate snapshotDate,
            long sourceBytes,
            long downloadedBytes,
            String downloadChecksum,
            String importerVersion,
            String state,
            String failureCode,
            long processedRecords,
            boolean recordsComplete,
            long insertedPuzzles,
            long updatedPuzzles,
            long unchangedPuzzles,
            long rejectedRecords,
            long conflictingRecords,
            long removedPuzzles,
            long retainedPuzzles,
            Long recordCount,
            boolean sourceDeleted,
            long startedAtMs,
            long updatedAtMs,
            Long completedAtMs) {}

    record NewImport(
            String sourceUrl,
            String sourceEtag,
            long sourceLastModifiedMs,
            LocalDate snapshotDate,
            long sourceBytes,
            String importerVersion,
            long nowMs) {}

    sealed interface Entry permits Accepted, Rejected {}

    record Accepted(long recordNumber, PuzzleImportBatch.PuzzleRow row) implements Entry {}

    record Rejected(long recordNumber, String externalId, String reason) implements Entry {}

    record IssueRow(long recordNumber, String kind, String externalId, String reason) {}

    record RemovalBatch(int removed, int retained, long lastImportId, long lastPuzzleId, boolean done) {}
}
