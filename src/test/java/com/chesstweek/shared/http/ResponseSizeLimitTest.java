package com.chesstweek.shared.http;

import java.net.URI;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class ResponseSizeLimitTest {

    private static final URI ADDRESS = URI.create("https://service.example/answer");
    private static final int LIMIT = 100;

    @Test
    void anAnswerOfExactlyTheLimitIsRead() {
        var server = new Server();
        String answer = "x".repeat(LIMIT);
        server.upstream.expect(requestTo(ADDRESS)).andRespond(withSuccess(answer, MediaType.TEXT_PLAIN));

        assertThat(server.client.get().uri(ADDRESS).retrieve().body(String.class)).isEqualTo(answer);
    }

    @Test
    void anAnswerOneBytePastTheLimitIsRefused() {
        var server = new Server();
        server.upstream.expect(requestTo(ADDRESS))
                .andRespond(withSuccess("x".repeat(LIMIT + 1), MediaType.TEXT_PLAIN));

        assertThatThrownBy(() -> server.client.get().uri(ADDRESS).retrieve().body(String.class))
                .isInstanceOf(RestClientException.class);
    }

    @Test
    void aLargeJsonAnswerIsRefusedBeforeItIsParsed() {
        var server = new Server();
        String answer = "{\"name\":\"" + "x".repeat(LIMIT * 10) + "\"}";
        server.upstream.expect(requestTo(ADDRESS)).andRespond(withSuccess(answer, MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> server.client.get().uri(ADDRESS).retrieve().body(Named.class))
                .isInstanceOf(RestClientException.class);
    }

    @Test
    void aLargeErrorAnswerStillReportsItsStatus() {
        var server = new Server();
        server.upstream.expect(requestTo(ADDRESS)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(MediaType.TEXT_PLAIN)
                .body("x".repeat(LIMIT * 10)));

        assertThatThrownBy(() -> server.client.get().uri(ADDRESS).retrieve().body(String.class))
                .isInstanceOfSatisfying(RestClientResponseException.class,
                        exception -> assertThat(exception.getStatusCode().value()).isEqualTo(503));
    }

    @Test
    void theLimitMustBePositive() {
        assertThatIllegalArgumentException().isThrownBy(() -> new ResponseSizeLimit(0));
    }

    private record Named(String name) {}

    private static final class Server {
        private final MockRestServiceServer upstream;
        private final RestClient client;

        Server() {
            RestClient.Builder builder = RestClient.builder().requestInterceptor(new ResponseSizeLimit(LIMIT));
            upstream = MockRestServiceServer.bindTo(builder).build();
            client = builder.build();
        }
    }
}
