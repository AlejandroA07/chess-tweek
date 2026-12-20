package com.chesstweek.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Answers the errors Spring raises around a controller (an unknown address, a wrong method, a
 * body it cannot read) and any unexpected failure in the app's one error shape, in place of
 * Spring's default body (platform upgrade Part 5.5). Spring keeps choosing the status and its
 * headers, such as {@code Allow}; the code depends only on the status, so nothing about the
 * failure itself is sent.
 */
@RestControllerAdvice
public final class ApiErrorHandler extends ResponseEntityExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiErrorHandler.class);

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiError> unexpected(Exception exception) {
        LOG.error("Unexpected failure while answering a request", exception);
        return ApiError.of(HttpStatus.INTERNAL_SERVER_ERROR, ApiError.SERVER_ERROR);
    }

    @Override
    protected ResponseEntity<Object> createResponseEntity(
            Object body, HttpHeaders headers, HttpStatusCode statusCode, WebRequest request) {
        return ResponseEntity.status(statusCode)
                .headers(headers)
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ApiError(codeFor(statusCode)));
    }

    static String codeFor(HttpStatusCode status) {
        HttpStatus known = HttpStatus.resolve(status.value());
        if (known == null) {
            return status.is4xxClientError() ? ApiError.INVALID_REQUEST : ApiError.SERVER_ERROR;
        }
        return switch (known) {
            case FORBIDDEN -> ApiError.REQUEST_REFUSED;
            case NOT_FOUND -> ApiError.NOT_FOUND;
            case METHOD_NOT_ALLOWED -> ApiError.METHOD_NOT_ALLOWED;
            case UNSUPPORTED_MEDIA_TYPE -> ApiError.UNSUPPORTED_MEDIA_TYPE;
            default -> known.is4xxClientError() ? ApiError.INVALID_REQUEST : ApiError.SERVER_ERROR;
        };
    }
}
