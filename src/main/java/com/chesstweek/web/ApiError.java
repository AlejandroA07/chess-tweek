package com.chesstweek.web;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * The one shape of every API error: {@code {"error": "<code>"}}, where the code is a short,
 * stable word the interface maps to its own message (platform upgrade Part 5.5, owner decision
 * 30). Errors are never cached.
 */
public record ApiError(String error) {

    /** A request Spring itself could not read, such as a body that is not JSON. */
    public static final String INVALID_REQUEST = "invalid_request";
    /** A request the guards refuse: another Host, or a change from another origin. */
    public static final String REQUEST_REFUSED = "request_refused";
    public static final String NOT_FOUND = "not_found";
    public static final String METHOD_NOT_ALLOWED = "method_not_allowed";
    public static final String UNSUPPORTED_MEDIA_TYPE = "unsupported_media_type";
    /** An unexpected failure; the details stay in the server's log. */
    public static final String SERVER_ERROR = "server_error";

    public static ResponseEntity<ApiError> of(HttpStatusCode status, String code) {
        // The type is set here, not left to the request's Accept header, so that even a request
        // that accepts only HTML is told what went wrong.
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ApiError(code));
    }

    /** The answer to a change that does not come from the app's own page. */
    public static ResponseEntity<ApiError> refused() {
        return of(HttpStatus.FORBIDDEN, REQUEST_REFUSED);
    }
}
