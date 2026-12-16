package com.chesstweek.composition.web;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;

class StaticResourceCachingTest {

    private static final Pattern SCRIPT = Pattern.compile("/assets/index-[A-Za-z0-9_-]+\\.js");
    private static final Pattern ICON = Pattern.compile(
            "<link rel=\"icon\" type=\"image/svg\\+xml\" href=\"(/assets/favicon-[A-Za-z0-9_-]+\\.svg)\"");

    @Test
    void neverLetsTheBrowserReuseAStaleApplicationPage(@TempDir Path temporaryDirectory)
            throws Exception {
        try (var application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.SERVLET)
                .run(
                        "--server.port=0",
                        "--chess-tweek.database.path="
                                + MigratedDatabase.at(temporaryDirectory.resolve("runtime/chess-tweek.db")),
                        "--chess-tweek.install-key.path=" + temporaryDirectory.resolve("keys/install.key"),
                        "--logging.level.root=OFF")) {
            String base = "http://127.0.0.1:"
                    + application.getEnvironment().getProperty("local.server.port");
            HttpClient client = HttpClient.newHttpClient();

            for (String page : new String[] {"/", "/index.html"}) {
                HttpResponse<String> response = get(client, base + page);
                assertThat(response.statusCode()).as(page).isEqualTo(200);
                assertThat(response.headers().firstValue("Cache-Control"))
                        .as(page)
                        .hasValue("no-store");
                assertThat(response.headers().firstValue("Last-Modified")).as(page).isEmpty();
                assertThat(response.body()).as(page).contains("<div id=\"root\">");
            }

            Matcher script = SCRIPT.matcher(get(client, base + "/index.html").body());
            assertThat(script.find()).as("built page references a hashed script").isTrue();
            HttpResponse<String> asset = get(client, base + script.group());
            assertThat(asset.statusCode()).isEqualTo(200);
            assertThat(asset.headers().firstValue("Cache-Control"))
                    .hasValueSatisfying(value -> assertThat(value)
                            .contains("max-age=31536000")
                            .contains("immutable"));

            Matcher icon = ICON.matcher(get(client, base + "/index.html").body());
            assertThat(icon.find()).as("built page references a hashed favicon").isTrue();
            HttpResponse<String> favicon = get(client, base + icon.group(1));
            assertThat(favicon.statusCode()).isEqualTo(200);
            assertThat(favicon.headers().firstValue("Content-Type"))
                    .hasValueSatisfying(value -> assertThat(value).startsWith("image/svg+xml"));
            assertThat(favicon.body()).contains("<svg");

            // The API answers only a browser that opened the start link (platform upgrade Part 2.2).
            assertThat(get(client, base + "/api/health").statusCode()).isEqualTo(401);
            // An encoded or padded path reaches the same controller, so it meets the same guard.
            for (String path : new String[] {"/%61pi/health", "/api;x/health", "/api/./health"}) {
                assertThat(get(client, base + path).statusCode()).as(path).isNotEqualTo(200);
            }
            HttpResponse<String> head = client.send(
                    HttpRequest.newBuilder(URI.create(base + "/api/health"))
                            .method("HEAD", HttpRequest.BodyPublishers.noBody()).build(),
                    HttpResponse.BodyHandlers.ofString());
            assertThat(head.statusCode()).isEqualTo(401);
            String key = Files.readString(temporaryDirectory.resolve("keys/install.key"));
            HttpResponse<String> open = get(client, base + "/open?key=" + key);
            assertThat(open.statusCode()).isEqualTo(303);
            String cookie = open.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
            HttpResponse<String> api = client.send(
                    HttpRequest.newBuilder(URI.create(base + "/api/health")).header("Cookie", cookie).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            assertThat(api.statusCode()).isEqualTo(200);
        }
    }

    private static HttpResponse<String> get(HttpClient client, String url) throws Exception {
        return client.send(
                HttpRequest.newBuilder(URI.create(url)).GET().build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
