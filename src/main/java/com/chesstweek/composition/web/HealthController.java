package com.chesstweek.composition.web;

import com.fasterxml.jackson.annotation.JsonValue;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public final class HealthController {

    @GetMapping("/health")
    public HealthResponse health() {
        return new HealthResponse(HealthStatus.OK);
    }

    public record HealthResponse(HealthStatus status) {}

    /** The application answers; there is no other status. */
    public enum HealthStatus {
        OK;

        @JsonValue
        String json() {
            return "ok";
        }
    }
}
