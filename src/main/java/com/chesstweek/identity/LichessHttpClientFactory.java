package com.chesstweek.identity;

import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import com.chesstweek.shared.http.ResponseSizeLimit;

final class LichessHttpClientFactory {

    /** Lichess account and token answers are a few kilobytes; anything far larger is refused. */
    static final long MAX_RESPONSE_BYTES = 256 * 1024;

    private LichessHttpClientFactory() {}

    static RestClient create() {
        var httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        var requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder()
                .requestFactory(requestFactory)
                .requestInterceptor(new ResponseSizeLimit(MAX_RESPONSE_BYTES))
                .build();
    }
}
