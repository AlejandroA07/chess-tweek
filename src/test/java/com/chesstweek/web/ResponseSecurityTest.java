package com.chesstweek.web;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The running app's answers carry the browser security headers of platform upgrade Part 2.2,
 * and the health check, like every API address, needs the install cookie.
 */
class ResponseSecurityTest {

    @TempDir
    static Path folder;

    private static ConfigurableApplicationContext application;
    private static String base;
    private static String cookie;
    private static final HttpClient CLIENT = HttpClient.newHttpClient();

    @BeforeAll
    static void start() throws Exception {
        application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.SERVLET)
                .run(
                        "--server.port=0",
                        "--chess-tweek.database.path="
                                + MigratedDatabase.at(folder.resolve("runtime/chess-tweek.db")),
                        "--chess-tweek.install-key.path=" + folder.resolve("keys/install.key"),
                        "--logging.level.root=OFF");
        base = "http://127.0.0.1:" + application.getEnvironment().getProperty("local.server.port");
        HttpResponse<String> page = send(HttpRequest.newBuilder(URI.create(base + "/")).GET());
        cookie = page.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
    }

    @AfterAll
    static void stop() {
        application.close();
    }

    @Test
    void theHealthCheckWithoutTheInstallCookieIsRefused() throws Exception {
        HttpResponse<String> response = send(HttpRequest.newBuilder(URI.create(base + "/api/health")).GET());

        assertThat(response.statusCode()).isEqualTo(401);
        assertThat(response.body()).isEqualTo("{\"error\":\"install_key_required\"}");
    }

    @Test
    void theHealthCheckWithTheInstallCookieAnswers() throws Exception {
        HttpResponse<String> response = send(api("/api/health").GET());

        assertThat(response.statusCode()).isEqualTo(200);
        assertSecurityHeaders(response);
    }

    @Test
    void thePageCarriesTheSecurityHeaders() throws Exception {
        assertSecurityHeaders(send(HttpRequest.newBuilder(URI.create(base + "/")).GET()));
    }

    @Test
    void onlyTheEnginesWorkerMayCompileWebAssembly() throws Exception {
        HttpResponse<String> response = send(
                HttpRequest.newBuilder(URI.create(base + "/engine/stockfish-19-lite-single.js")).GET());

        assertThat(response.headers().allValues("Content-Security-Policy"))
                .containsExactly(RequestGuardFilter.ENGINE_CONTENT_SECURITY_POLICY);
        assertThat(RequestGuardFilter.ENGINE_CONTENT_SECURITY_POLICY)
                .contains("script-src 'self' 'wasm-unsafe-eval';", "object-src 'none'");
        assertThat(RequestGuardFilter.CONTENT_SECURITY_POLICY).doesNotContain("wasm");
    }

    @Test
    void aRefusedRequestCarriesTheSecurityHeadersToo() throws Exception {
        HttpResponse<String> response = send(HttpRequest.newBuilder(URI.create(base + "/api/games")).GET());

        assertThat(response.statusCode()).isEqualTo(401);
        assertSecurityHeaders(response);
    }

    @Test
    void theOAuthCallbackSendsEachHeaderOnce() throws Exception {
        HttpResponse<String> response = send(HttpRequest.newBuilder(URI.create(base + "/api/lichess/callback")).GET());

        assertThat(response.statusCode()).isEqualTo(303);
        assertSecurityHeaders(response, "no-referrer");
    }

    private static void assertSecurityHeaders(HttpResponse<String> response) {
        assertSecurityHeaders(response, "same-origin");
    }

    /** The OAuth callback keeps its stricter referrer policy, so its address never leaves the app. */
    private static void assertSecurityHeaders(HttpResponse<String> response, String referrerPolicy) {
        var headers = response.headers();
        assertThat(headers.allValues("Content-Security-Policy"))
                .containsExactly(RequestGuardFilter.CONTENT_SECURITY_POLICY);
        assertThat(RequestGuardFilter.CONTENT_SECURITY_POLICY)
                .contains("frame-ancestors 'none'", "script-src 'self'", "object-src 'none'");
        assertThat(headers.allValues("X-Content-Type-Options")).containsExactly("nosniff");
        assertThat(headers.allValues("Referrer-Policy")).containsExactly(referrerPolicy);
        assertThat(headers.allValues("Cross-Origin-Resource-Policy")).containsExactly("same-origin");
    }

    private static HttpRequest.Builder api(String path) {
        return HttpRequest.newBuilder(URI.create(base + path)).header("Cookie", cookie);
    }

    private static HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return CLIENT.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
}
