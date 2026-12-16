package com.chesstweek.web;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The guards every request passes before any controller (platform upgrade Part 2.2), in order:
 * <ol>
 *   <li>The {@code Host} must be the app's own loopback address, which stops DNS rebinding.</li>
 *   <li>{@code GET /open?key=...}, the start link, trades the install key for the install cookie.</li>
 *   <li>Every API request must carry the install cookie. The Lichess OAuth callback is the one
 *       exception: Lichess redirects the browser there from another site, so the SameSite=Strict
 *       cookie is not sent, and the callback is guarded by its OAuth state instead.</li>
 *   <li>Every API change must come from the app's own origin.</li>
 * </ol>
 * Controllers keep their own session, origin, and input checks.
 */
@Component
@ConditionalOnWebApplication
@Order(Ordered.HIGHEST_PRECEDENCE)
public final class RequestGuardFilter extends OncePerRequestFilter {

    static final String COOKIE_NAME = "__Host-chess_tweek_install";
    static final String OPEN_PATH = "/open";
    static final String KEY_PARAMETER = "key";
    private static final String LICHESS_CALLBACK_PATH = "/api/lichess/callback";
    /** The longest lifetime browsers accept for a cookie. */
    private static final Duration COOKIE_AGE = Duration.ofDays(400);
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");

    private final InstallKey installKey;

    public RequestGuardFilter(InstallKey installKey) {
        this.installKey = installKey;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!LoopbackRequestPolicy.isLocalHost(request)) {
            refuse(response, HttpStatus.FORBIDDEN);
            return;
        }
        // The servlet path is decoded and normalized, as the controllers' mappings see it.
        String path = request.getServletPath() + (request.getPathInfo() == null ? "" : request.getPathInfo());
        if (path.equals(OPEN_PATH)) {
            open(request, response);
            return;
        }
        if (path.equals("/api") || path.startsWith("/api/")) {
            boolean lichessCallback = path.equals(LICHESS_CALLBACK_PATH) && request.getMethod().equals("GET");
            if (!lichessCallback && !carriesInstallKey(request)) {
                installKeyRequired(response);
                return;
            }
            if (!SAFE_METHODS.contains(request.getMethod()) && !LoopbackRequestPolicy.isSameOrigin(request)) {
                refuse(response, HttpStatus.FORBIDDEN);
                return;
            }
        }
        chain.doFilter(request, response);
    }

    private void open(HttpServletRequest request, HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());
        response.setHeader("Referrer-Policy", "no-referrer");
        if (!request.getMethod().equals("GET") || !installKey.matches(request.getParameter(KEY_PARAMETER))) {
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setContentType(MediaType.TEXT_PLAIN_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write(
                    "This link is not valid. Open Chess Tweek with the link its start command printed.");
            return;
        }
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, installKey.value())
                .path("/")
                .maxAge(COOKIE_AGE)
                .secure(true)
                .httpOnly(true)
                .sameSite("Strict")
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        response.setStatus(HttpStatus.SEE_OTHER.value());
        response.setHeader(HttpHeaders.LOCATION, "/");
    }

    private boolean carriesInstallKey(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return false;
        }
        for (Cookie cookie : cookies) {
            if (cookie.getName().equals(COOKIE_NAME) && installKey.matches(cookie.getValue())) {
                return true;
            }
        }
        return false;
    }

    private static void installKeyRequired(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.UNAUTHORIZED.value());
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"" + TrainingErrorCodes.INSTALL_KEY_REQUIRED + "\"}");
    }

    private static void refuse(HttpServletResponse response, HttpStatus status) {
        response.setStatus(status.value());
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());
    }
}
