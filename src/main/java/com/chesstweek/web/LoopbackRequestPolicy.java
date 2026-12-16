package com.chesstweek.web;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpHeaders;

public final class LoopbackRequestPolicy {

    /** The app listens only here ({@code server.address}). */
    private static final String LOCAL_ADDRESS = "127.0.0.1";
    /**
     * The app's own origin. Its port is fixed at 8080, as the Lichess OAuth redirect address is;
     * a change from any other origin is refused.
     */
    private static final String LOCAL_ORIGIN = "http://" + LOCAL_ADDRESS + ":8080";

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
        return localHost(request).equals(request.getHeader(HttpHeaders.HOST));
    }

    /** The app's own address with the port the request arrived on. */
    private static String localHost(HttpServletRequest request) {
        return LOCAL_ADDRESS + ":" + request.getLocalPort();
    }

    /** The start link for an app listening on {@code port}. */
    static String startLink(int port, String key) {
        return "http://" + LOCAL_ADDRESS + ":" + port + RequestGuardFilter.OPEN_PATH
                + "?" + RequestGuardFilter.KEY_PARAMETER + "=" + key;
    }
}
