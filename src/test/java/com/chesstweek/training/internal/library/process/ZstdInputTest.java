package com.chesstweek.training.internal.library.process;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.github.luben.zstd.ZstdOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIOException;

class ZstdInputTest {

    private static final String TEXT = "PuzzleId,FEN,Moves\n" + "00001,fen,e2e4\n".repeat(20_000);

    @TempDir
    Path directory;

    @Test
    void readsAValidSnapshotAndCountsTheCompressedBytes() throws Exception {
        Path file = write("valid.zst", compress(TEXT));
        var consumed = new AtomicLong();

        try (InputStream input = ZstdInput.open(file, consumed)) {
            assertThat(new String(input.readAllBytes(), StandardCharsets.UTF_8)).isEqualTo(TEXT);
        }

        assertThat(consumed).hasValue(Files.size(file));
        assertThat(ZstdInput.test(file)).isTrue();
    }

    @Test
    void readsEveryFrameOfAConcatenatedSnapshot() throws Exception {
        byte[] first = compress("first\n");
        byte[] second = compress("second\n");
        byte[] both = Arrays.copyOf(first, first.length + second.length);
        System.arraycopy(second, 0, both, first.length, second.length);
        Path file = write("frames.zst", both);

        try (InputStream input = ZstdInput.open(file)) {
            assertThat(new String(input.readAllBytes(), StandardCharsets.UTF_8)).isEqualTo("first\nsecond\n");
        }
        assertThat(ZstdInput.test(file)).isTrue();
    }

    @Test
    void rejectsATruncatedSnapshot() throws Exception {
        byte[] compressed = compress(TEXT);
        Path file = write("truncated.zst", Arrays.copyOf(compressed, compressed.length / 2));

        assertThat(ZstdInput.test(file)).isFalse();
        assertThatIOException().isThrownBy(() -> {
            try (InputStream input = ZstdInput.open(file)) {
                input.readAllBytes();
            }
        });
    }

    @Test
    void rejectsASnapshotWhoseContentChecksumDoesNotMatch() throws Exception {
        byte[] compressed = compress(TEXT);
        compressed[compressed.length - 1] ^= 0x5a;

        assertThat(ZstdInput.test(write("checksum.zst", compressed))).isFalse();
    }

    @Test
    void rejectsAFileThatIsNotZstd() throws Exception {
        assertThat(ZstdInput.test(write("plain.zst", TEXT.getBytes(StandardCharsets.UTF_8)))).isFalse();
        assertThat(ZstdInput.test(write("empty.zst", new byte[0]))).isTrue();
    }

    private Path write(String name, byte[] bytes) throws IOException {
        return Files.write(directory.resolve(name), bytes);
    }

    /** Compressed as the zstd program does by default: one frame with a content checksum. */
    private static byte[] compress(String text) throws IOException {
        var compressed = new ByteArrayOutputStream();
        try (var output = new ZstdOutputStream(compressed)) {
            output.setChecksum(true);
            output.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return compressed.toByteArray();
    }
}
