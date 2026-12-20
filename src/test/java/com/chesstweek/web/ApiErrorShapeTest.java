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
 * Every API error, including the ones Spring and the request guard produce before any
 * controller runs, answers with the one shape {@code {"error": "<code>"}} (platform upgrade
 * Part 5.5, owner decision 30).
 */
class ApiErrorShapeTest {

    private static final String APP_ORIGIN = "http://127.0.0.1:8080";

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
    void anUnknownApiAddressAnswersNotFound() throws Exception {
        assertError(send(api("/api/no-such-thing").GET()), 404, "not_found");
    }

    @Test
    void anUnknownPageAddressAnswersNotFoundInTheSameShape() throws Exception {
        assertError(
                send(HttpRequest.newBuilder(URI.create(base + "/no-such-page")).header("Accept", "text/html").GET()),
                404,
                "not_found");
    }

    @Test
    void aWrongMethodAnswersMethodNotAllowed() throws Exception {
        assertError(
                send(api("/api/health").header("Origin", APP_ORIGIN).DELETE()),
                405,
                "method_not_allowed");
    }

    @Test
    void aBodyThatIsNotJsonAnswersInvalidRequest() throws Exception {
        assertError(
                send(api("/api/profile")
                        .header("Origin", APP_ORIGIN)
                        .header("Content-Type", "application/json")
                        .method("PATCH", HttpRequest.BodyPublishers.ofString("{not json"))),
                400,
                "invalid_request");
    }

    @Test
    void aChangeFromAnotherOriginAnswersRequestRefused() throws Exception {
        assertError(
                send(api("/api/profile")
                        .header("Origin", "https://attacker.example")
                        .header("Content-Type", "application/json")
                        .method("PATCH", HttpRequest.BodyPublishers.ofString("{}"))),
                403,
                "request_refused");
    }

    @Test
    void aMissingInstallCookieKeepsItsOwnCode() throws Exception {
        assertError(
                send(HttpRequest.newBuilder(URI.create(base + "/api/health")).GET()),
                401,
                "install_key_required");
    }

    private static HttpRequest.Builder api(String path) {
        return HttpRequest.newBuilder(URI.create(base + path)).header("Cookie", cookie);
    }

    private static HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return CLIENT.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private static void assertError(HttpResponse<String> response, int status, String code) {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(status);
        assertThat(response.headers().firstValue("Content-Type"))
                .hasValueSatisfying(type -> assertThat(type).startsWith("application/json"));
        assertThat(response.headers().firstValue("Cache-Control")).hasValue("no-store");
        assertThat(response.body()).isEqualTo("{\"error\":\"" + code + "\"}");
    }
}
