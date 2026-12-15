package com.chesstweek.web;

import org.springframework.http.ResponseCookie;

import com.chesstweek.identity.LichessSessionService;

public final class LichessSessionCookies {

    private LichessSessionCookies() {}

    public static ResponseCookie cleared() {
        return ResponseCookie.from(LichessSessionService.COOKIE_NAME, "")
                .path("/")
                .maxAge(0)
                .secure(true)
                .httpOnly(true)
                .sameSite("Strict")
                .build();
    }
}
