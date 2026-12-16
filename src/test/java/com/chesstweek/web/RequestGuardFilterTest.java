package com.chesstweek.web;

import java.nio.file.Path;
import java.security.SecureRandom;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class RequestGuardFilterTest {

    private static final String WRONG_KEY = "A".repeat(43);

    @TempDir
    Path folder;

    private InstallKey key;
    private RequestGuardFilter filter;

    @BeforeEach
    void setUp() {
        key = InstallKey.loadOrCreate(folder.resolve("var/install.key"), new SecureRandom());
        filter = new RequestGuardFilter(key);
    }

    @Test
    void anApiReadWithTheInstallCookieReachesTheController() throws Exception {
        Result result = run(withCookie(request("GET", "/api/games"), key.value()));

        assertThat(result.passed()).isTrue();
    }

    @Test
    void anotherHostIsRefusedEvenWithTheInstallCookie() throws Exception {
        var rebound = withCookie(request("GET", "/api/games"), key.value());
        rebound.removeHeader("Host");
        rebound.addHeader("Host", "attacker.example:8080");

        Result result = run(rebound);

        assertThat(result.passed()).isFalse();
        assertThat(result.response().getStatus()).isEqualTo(403);
    }

    @Test
    void theAppAddressWithAnotherPortIsRefused() throws Exception {
        var otherPort = withCookie(request("GET", "/api/games"), key.value());
        otherPort.removeHeader("Host");
        otherPort.addHeader("Host", "127.0.0.1:9090");

        assertThat(run(otherPort).response().getStatus()).isEqualTo(403);
    }

    @Test
    void localhostByNameAndAMissingHostAreRefused() throws Exception {
        var byName = request("GET", "/");
        byName.removeHeader("Host");
        byName.addHeader("Host", "localhost:8080");
        var missing = request("GET", "/");
        missing.removeHeader("Host");

        assertThat(run(byName).response().getStatus()).isEqualTo(403);
        assertThat(run(missing).response().getStatus()).isEqualTo(403);
    }

    @Test
    void anApiReadWithoutTheInstallCookieIsRefused() throws Exception {
        Result result = run(request("GET", "/api/games"));

        assertThat(result.passed()).isFalse();
        assertThat(result.response().getStatus()).isEqualTo(401);
        assertThat(result.response().getContentAsString()).isEqualTo("{\"error\":\"install_key_required\"}");
        assertThat(result.response().getHeader("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    void anApiReadWithAWrongOrMalformedCookieIsRefused() throws Exception {
        assertThat(run(withCookie(request("GET", "/api/games"), WRONG_KEY)).response().getStatus())
                .isEqualTo(401);
        assertThat(run(withCookie(request("GET", "/api/games"), "short")).response().getStatus())
                .isEqualTo(401);
    }

    @Test
    void theKeyUnderAnotherCookieNameIsRefused() throws Exception {
        var request = request("GET", "/api/games");
        request.setCookies(new Cookie("chess_tweek_install", key.value()));

        assertThat(run(request).response().getStatus()).isEqualTo(401);
    }

    @Test
    void theApiRootItselfNeedsTheInstallCookie() throws Exception {
        assertThat(run(request("GET", "/api")).response().getStatus()).isEqualTo(401);
    }

    @Test
    void anApiChangeFromAnotherOriginIsRefusedEvenWithTheInstallCookie() throws Exception {
        var crossSite = withCookie(request("POST", "/api/games/favorites"), key.value());
        crossSite.addHeader("Origin", "https://attacker.example");
        var noOrigin = withCookie(request("DELETE", "/api/games/favorites/1"), key.value());

        assertThat(run(crossSite).response().getStatus()).isEqualTo(403);
        assertThat(run(crossSite).passed()).isFalse();
        assertThat(run(noOrigin).response().getStatus()).isEqualTo(403);
    }

    @Test
    void aCrossSiteChangeIsRefusedEvenWhenItClaimsTheAppOrigin() throws Exception {
        var forged = withCookie(request("POST", "/api/games/favorites"), key.value());
        forged.addHeader("Origin", "http://127.0.0.1:8080");
        forged.addHeader("Sec-Fetch-Site", "cross-site");

        assertThat(run(forged).response().getStatus()).isEqualTo(403);
    }

    @Test
    void anApiChangeFromTheDevelopmentPageIsRefusedUntilTheProxyPresentsTheAppOrigin() throws Exception {
        var otherPort = withCookie(request("POST", "/api/games/favorites"), key.value());
        otherPort.addHeader("Origin", "http://127.0.0.1:5173");

        assertThat(run(otherPort).response().getStatus()).isEqualTo(403);
    }

    @Test
    void anApiChangeFromTheAppWithTheInstallCookieReachesTheController() throws Exception {
        var change = withCookie(request("POST", "/api/games/favorites"), key.value());
        change.addHeader("Origin", "http://127.0.0.1:8080");
        change.addHeader("Sec-Fetch-Site", "same-origin");

        assertThat(run(change).passed()).isTrue();
    }

    @Test
    void anApiChangeFromTheAppWithoutTheInstallCookieIsRefused() throws Exception {
        var change = request("POST", "/api/games/favorites");
        change.addHeader("Origin", "http://127.0.0.1:8080");

        assertThat(run(change).response().getStatus()).isEqualTo(401);
    }

    @Test
    void theLichessCallbackPassesWithoutTheInstallCookieButOnlyAsARead() throws Exception {
        assertThat(run(request("GET", "/api/lichess/callback")).passed()).isTrue();

        var post = request("POST", "/api/lichess/callback");
        post.addHeader("Origin", "http://127.0.0.1:8080");
        assertThat(run(post).response().getStatus()).isEqualTo(401);
        assertThat(run(request("GET", "/api/lichess/callback/other")).response().getStatus())
                .isEqualTo(401);
    }

    @Test
    void thePageAndItsAssetsNeedNoInstallCookie() throws Exception {
        assertThat(run(request("GET", "/")).passed()).isTrue();
        assertThat(run(request("GET", "/assets/index.js")).passed()).isTrue();
    }

    @Test
    void theStartLinkSetsTheInstallCookieAndLeavesTheKeyOutOfTheAddress() throws Exception {
        var open = request("GET", "/open");
        open.setParameter("key", key.value());

        Result result = run(open);

        assertThat(result.passed()).isFalse();
        assertThat(result.response().getStatus()).isEqualTo(303);
        assertThat(result.response().getHeader("Location")).isEqualTo("/");
        assertThat(result.response().getHeader("Referrer-Policy")).isEqualTo("no-referrer");
        assertThat(result.response().getHeader("Cache-Control")).isEqualTo("no-store");
        String cookie = result.response().getHeader("Set-Cookie");
        assertThat(cookie)
                .startsWith("__Host-chess_tweek_install=" + key.value() + ";")
                .contains("Path=/", "Secure", "HttpOnly", "SameSite=Strict", "Max-Age=34560000");
    }

    @Test
    void aWrongOrMissingStartKeySetsNoCookie() throws Exception {
        var wrong = request("GET", "/open");
        wrong.setParameter("key", WRONG_KEY);
        var missing = request("GET", "/open");

        for (var open : new MockHttpServletRequest[] {wrong, missing}) {
            Result result = run(open);
            assertThat(result.passed()).isFalse();
            assertThat(result.response().getStatus()).isEqualTo(403);
            assertThat(result.response().getHeader("Set-Cookie")).isNull();
            assertThat(result.response().getContentAsString()).doesNotContain(key.value());
        }
    }

    @Test
    void theStartLinkOnlyOpensWithAGet() throws Exception {
        var post = request("POST", "/open");
        post.setParameter("key", key.value());

        Result result = run(post);

        assertThat(result.response().getStatus()).isEqualTo(403);
        assertThat(result.response().getHeader("Set-Cookie")).isNull();
    }

    @Test
    void theStartLinkIsTheAppAddressWithTheKey() {
        assertThat(RequestGuardConfiguration.startLink(key, 8080))
                .isEqualTo("http://127.0.0.1:8080/open?key=" + key.value());
    }

    private Result run(MockHttpServletRequest request) throws Exception {
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        return new Result(chain.getRequest() != null, response);
    }

    private static MockHttpServletRequest request(String method, String path) {
        var request = new MockHttpServletRequest(method, path);
        request.setServletPath(path);
        request.setLocalPort(8080);
        request.addHeader("Host", "127.0.0.1:8080");
        return request;
    }

    private static MockHttpServletRequest withCookie(MockHttpServletRequest request, String value) {
        request.setCookies(new Cookie(RequestGuardFilter.COOKIE_NAME, value));
        return request;
    }

    private record Result(boolean passed, MockHttpServletResponse response) {}
}
