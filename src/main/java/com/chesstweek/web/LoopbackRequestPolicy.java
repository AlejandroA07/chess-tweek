package com.chesstweek.web;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpHeaders;

public final class LoopbackRequestPolicy {

    private static final String LOCAL_ADDRESS = "127.0.0.1";
    /** The app's own origin; it listens only on 127.0.0.1 ({@code server.address}). */
    static final String LOCAL_ORIGIN = "http://" + LOCAL_ADDRESS + ":8080";

    private LoopbackRequestPolicy() {}

    public static boolean isSameOrigin(HttpServletRequest request) {
        String fetchSite = request.getHeader("Sec-Fetch-Site");
        if (fetchSite != null && fetchSite.equalsIgnoreCase("cross-site")) {
            return false;
        }
        return LOCAL_ORIGIN.equals(request.getHeader(HttpHeaders.ORIGIN));
    }

    /**
     * Whether the request names the address and port it arrived on, 127.0.0.1. Any other
     * {@code Host}, such as a website's name resolved to 127.0.0.1 (DNS rebinding), is refused.
     */
    static boolean isLocalHost(HttpServletRequest request) {
        return (LOCAL_ADDRESS + ":" + request.getLocalPort()).equals(request.getHeader(HttpHeaders.HOST));
    }
}
