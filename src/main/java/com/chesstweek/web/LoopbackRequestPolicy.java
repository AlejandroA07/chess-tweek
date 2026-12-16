package com.chesstweek.web;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpHeaders;

public final class LoopbackRequestPolicy {

    /** The app's own address; it listens only here ({@code server.address} and {@code server.port}). */
    static final String LOCAL_HOST = "127.0.0.1:8080";
    static final String LOCAL_ORIGIN = "http://" + LOCAL_HOST;

    private LoopbackRequestPolicy() {}

    public static boolean isSameOrigin(HttpServletRequest request) {
        String fetchSite = request.getHeader("Sec-Fetch-Site");
        if (fetchSite != null && fetchSite.equalsIgnoreCase("cross-site")) {
            return false;
        }
        return LOCAL_ORIGIN.equals(request.getHeader(HttpHeaders.ORIGIN));
    }

    /**
     * Whether the request names the app's own address. Any other {@code Host}, such as a website's
     * name resolved to 127.0.0.1 (DNS rebinding), is refused.
     */
    static boolean isLocalHost(HttpServletRequest request) {
        return LOCAL_HOST.equals(request.getHeader(HttpHeaders.HOST));
    }
}
