package com.chesstweek.composition.web;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

class HealthControllerTest {

    @Test
    void reportsHealthy() {
        var response = new HealthController().health();

        assertThat(JsonMapper.builder().build().writeValueAsString(response)).isEqualTo("{\"status\":\"ok\"}");
    }
}
