package com.chesstweek.shared.http;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRequest;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.ClientHttpRequestExecution;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.ClientHttpResponse;

/**
 * Stops reading an outside service's answer once it passes a fixed size, so a broken or hostile
 * answer cannot fill the app's memory (issue #157, security review). Reading past the limit
 * fails with an {@link IOException}, which a {@code RestClient} reports as a
 * {@code RestClientException}.
 */
public final class ResponseSizeLimit implements ClientHttpRequestInterceptor {

    private final long maxBytes;

    public ResponseSizeLimit(long maxBytes) {
        if (maxBytes < 1) {
            throw new IllegalArgumentException("The limit must be positive");
        }
        this.maxBytes = maxBytes;
    }

    @Override
    public ClientHttpResponse intercept(HttpRequest request, byte[] body, ClientHttpRequestExecution execution)
            throws IOException {
        return new Limited(execution.execute(request, body), maxBytes);
    }

    private record Limited(ClientHttpResponse response, long maxBytes) implements ClientHttpResponse {

        @Override
        public HttpStatusCode getStatusCode() throws IOException {
            return response.getStatusCode();
        }

        @Override
        public String getStatusText() throws IOException {
            return response.getStatusText();
        }

        @Override
        public HttpHeaders getHeaders() {
            return response.getHeaders();
        }

        @Override
        public InputStream getBody() throws IOException {
            return new LimitedStream(response.getBody(), maxBytes);
        }

        @Override
        public void close() {
            response.close();
        }
    }

    private static final class LimitedStream extends FilterInputStream {

        private long remaining;

        LimitedStream(InputStream in, long maxBytes) {
            super(in);
            this.remaining = maxBytes;
        }

        @Override
        public int read() throws IOException {
            int next = super.read();
            if (next >= 0) {
                count(1);
            }
            return next;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            // Ask for one byte past the limit at most, so an answer of exactly the limit passes.
            int read = super.read(buffer, offset, (int) Math.min(length, remaining + 1));
            if (read > 0) {
                count(read);
            }
            return read;
        }

        @Override
        public long skip(long count) throws IOException {
            long skipped = super.skip(Math.min(count, remaining + 1));
            count(skipped);
            return skipped;
        }

        @Override
        public boolean markSupported() {
            return false;
        }

        @Override
        public synchronized void mark(int limit) {
            // Marking is not supported: a reset would let the limit be read twice.
        }

        @Override
        public synchronized void reset() throws IOException {
            throw new IOException("Mark and reset are not supported");
        }

        private void count(long read) throws IOException {
            remaining -= read;
            if (remaining < 0) {
                throw new IOException("The answer is larger than the allowed size");
            }
        }
    }
}
