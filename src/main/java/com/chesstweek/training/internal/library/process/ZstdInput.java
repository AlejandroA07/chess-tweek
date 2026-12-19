package com.chesstweek.training.internal.library.process;

import java.io.BufferedInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicLong;

import com.github.luben.zstd.ZstdInputStream;

/**
 * Reads a local zstd snapshot inside the application with the bundled {@code zstd-jni} library
 * (platform upgrade Part 3.3), so no zstd program is needed. A truncated or damaged stream, and a
 * frame whose content checksum does not match, fail with an {@link IOException}.
 */
public final class ZstdInput {

    private static final int BUFFER_BYTES = 256 * 1024;

    private ZstdInput() {}

    public static InputStream open(Path file) throws IOException {
        return open(file, new AtomicLong());
    }

    /** Decompresses {@code file}; {@code consumed} receives the compressed bytes read so far. */
    public static InputStream open(Path file, AtomicLong consumed) throws IOException {
        InputStream source = new CountingInputStream(Files.newInputStream(file), consumed);
        try {
            return new ZstdInputStream(new BufferedInputStream(source, BUFFER_BYTES));
        } catch (IOException | RuntimeException exception) {
            source.close();
            throw exception;
        }
    }

    /**
     * Decompresses the whole file and discards the output, so every frame and its content checksum
     * is checked. False when the file is not a complete, valid zstd stream.
     */
    public static boolean test(Path file) throws IOException {
        byte[] buffer = new byte[BUFFER_BYTES];
        try (InputStream input = open(file)) {
            while (input.read(buffer) != -1) {
                if (Thread.currentThread().isInterrupted()) {
                    throw new IOException("Compressed puzzle test was interrupted");
                }
            }
            return true;
        } catch (IOException exception) {
            if (Thread.currentThread().isInterrupted()) {
                throw exception;
            }
            return false;
        }
    }

    /** Counts the compressed bytes the decompressor has taken from the file. */
    private static final class CountingInputStream extends FilterInputStream {
        private final AtomicLong consumed;

        private CountingInputStream(InputStream input, AtomicLong consumed) {
            super(input);
            this.consumed = consumed;
        }

        @Override
        public int read() throws IOException {
            int value = super.read();
            if (value != -1) {
                consumed.incrementAndGet();
            }
            return value;
        }

        @Override
        public int read(byte[] bytes, int offset, int length) throws IOException {
            int count = super.read(bytes, offset, length);
            if (count > 0) {
                consumed.addAndGet(count);
            }
            return count;
        }

        @Override
        public long skip(long count) throws IOException {
            long skipped = super.skip(count);
            if (skipped > 0) {
                consumed.addAndGet(skipped);
            }
            return skipped;
        }
    }
}
