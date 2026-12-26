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
 *   <li>Loading the app's page or its files sets the install cookie when the browser lacks it
 *       (owner decision 11). Only the app's own Host gets this far, so another website cannot.</li>
 *   <li>Every API request must carry the install cookie. The Lichess OAuth callback is the one
 *       exception: Lichess redirects the browser there from another site, so the SameSite=Strict
 *       cookie is not sent, and the callback is guarded by its OAuth state instead.</li>
 *   <li>Every API change must come from the app's own origin.</li>
 * </ol>
 * Every response, refused ones included, carries the browser security headers of Part 2.2.
 * Controllers keep their own session, origin, and input checks.
 */
@Component
@ConditionalOnWebApplication
@Order(Ordered.HIGHEST_PRECEDENCE)
public final class RequestGuardFilter extends OncePerRequestFilter {

    static final String COOKIE_NAME = "__Host-chess_tweek_install";
    private static final String LICHESS_CALLBACK_PATH = "/api/lichess/callback";
    /** The longest lifetime browsers accept for a cookie. */
    private static final Duration COOKIE_AGE = Duration.ofDays(400);
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");
    /**
     * Only the app's own files run, load, or are fetched; nothing may frame the app. The fonts
     * carry a few inline {@code data:} files. The Lichess form posts to the app, which redirects
     * to Lichess to sign in, so Lichess is an allowed form target.
     */
    static final String CONTENT_SECURITY_POLICY = String.join("; ",
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' data:",
            "font-src 'self' data:",
            "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'self' https://lichess.org",
            "frame-ancestors 'none'");
    /** The built-in Stockfish is a worker with its own policy, so only it may compile WebAssembly. */
    static final String ENGINE_PATH = "/engine/";
    static final String ENGINE_CONTENT_SECURITY_POLICY =
            CONTENT_SECURITY_POLICY.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

    private final InstallKey installKey;

    public RequestGuardFilter(InstallKey installKey) {
        this.installKey = installKey;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // The servlet path is decoded and normalized, as the controllers' mappings see it.
        String path = request.getServletPath() + (request.getPathInfo() == null ? "" : request.getPathInfo());
        addSecurityHeaders(response, path);
        if (!LoopbackRequestPolicy.isLocalHost(request)) {
            refuse(response);
            return;
        }
        if (path.equals("/api") || path.startsWith("/api/")) {
            boolean lichessCallback = path.equals(LICHESS_CALLBACK_PATH) && request.getMethod().equals("GET");
            if (!lichessCallback && !carriesInstallKey(request)) {
                installKeyRequired(response);
                return;
            }
            if (!SAFE_METHODS.contains(request.getMethod()) && !LoopbackRequestPolicy.isSameOrigin(request)) {
                refuse(response);
                return;
            }
        } else if (!carriesInstallKey(request)) {
            response.addHeader(HttpHeaders.SET_COOKIE, installCookie().toString());
        }
        chain.doFilter(request, response);
    }

    private static void addSecurityHeaders(HttpServletResponse response, String path) {
        response.setHeader("Content-Security-Policy",
                path.startsWith(ENGINE_PATH) ? ENGINE_CONTENT_SECURITY_POLICY : CONTENT_SECURITY_POLICY);
        response.setHeader("X-Content-Type-Options", "nosniff");
        // Not "no-referrer": with it, browsers send "Origin: null" on the app's own form posts
        // (the Lichess connect form), and the same-origin guard would refuse them.
        response.setHeader("Referrer-Policy", "same-origin");
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }

    private ResponseCookie installCookie() {
        return ResponseCookie.from(COOKIE_NAME, installKey.value())
                .path("/")
                .maxAge(COOKIE_AGE)
                .secure(true)
                .httpOnly(true)
                .sameSite("Strict")
                .build();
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
        refuse(response, HttpStatus.UNAUTHORIZED, TrainingErrorCodes.INSTALL_KEY_REQUIRED);
    }

    private static void refuse(HttpServletResponse response) throws IOException {
        refuse(response, HttpStatus.FORBIDDEN, ApiError.REQUEST_REFUSED);
    }

    /** Writes the app's one error shape (Part 5.5); the codes are fixed words, never input. */
    private static void refuse(HttpServletResponse response, HttpStatus status, String code) throws IOException {
        response.setStatus(status.value());
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"" + code + "\"}");
    }
}
