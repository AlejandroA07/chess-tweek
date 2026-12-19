package com.chesstweek.puzzles.application;

import java.io.InputStream;
import java.time.Instant;
import java.time.LocalDate;

/** Where the full Puzzle snapshot is downloaded from: the official Lichess Puzzle export. */
public interface CorpusSource {

    /** The one URL that is ever requested. */
    String url();

    /** The published snapshot's identity, without its body. */
    RemoteSnapshot head() throws SourceException;

    /**
     * Opens the snapshot body from {@code offset}. A partial download resumes only while the
     * server still publishes the same strong ETag; otherwise the snapshot has changed.
     */
    Download open(RemoteSnapshot expected, long offset) throws SourceException;

    /** The validated identity of the published snapshot. */
    record RemoteSnapshot(String url, String etag, Instant lastModified, LocalDate snapshotDate, long bytes) {}

    /** A response body positioned at {@code offset}; {@code offset} is 0 when the server restarted. */
    record Download(InputStream body, long offset) {}

    /** A failed request, named by the stable code the import reports. */
    final class SourceException extends Exception {
        private static final long serialVersionUID = 1L;

        private final String code;

        public SourceException(String code) {
            super(code);
            this.code = code;
        }

        public SourceException(String code, Throwable cause) {
            super(code, cause);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }
}
