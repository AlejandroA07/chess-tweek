package com.chesstweek.web;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;

class ApiErrorHandlerTest {

    @Test
    void anUnexpectedFailureSendsOnlyTheServerErrorCode() {
        ResponseEntity<ApiError> response = new ApiErrorHandler()
                .unexpected(new IllegalStateException("C:/private/path and a token"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody()).isEqualTo(new ApiError("server_error"));
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_JSON);
    }

    @Test
    void eachStatusMapsToAStableCode() {
        assertThat(ApiErrorHandler.codeFor(HttpStatus.BAD_REQUEST)).isEqualTo("invalid_request");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.FORBIDDEN)).isEqualTo("request_refused");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.NOT_FOUND)).isEqualTo("not_found");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.METHOD_NOT_ALLOWED)).isEqualTo("method_not_allowed");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.UNSUPPORTED_MEDIA_TYPE))
                .isEqualTo("unsupported_media_type");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.NOT_ACCEPTABLE)).isEqualTo("invalid_request");
        assertThat(ApiErrorHandler.codeFor(HttpStatus.SERVICE_UNAVAILABLE)).isEqualTo("server_error");
        assertThat(ApiErrorHandler.codeFor(HttpStatusCode.valueOf(499))).isEqualTo("invalid_request");
        assertThat(ApiErrorHandler.codeFor(HttpStatusCode.valueOf(599))).isEqualTo("server_error");
    }
}
