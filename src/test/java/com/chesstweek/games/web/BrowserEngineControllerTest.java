package com.chesstweek.games.web;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.games.api.BrowserEngine;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BrowserEngineControllerTest {

    private static final String COMMANDS = "/api/engine/browser/commands";
    private static final String OUTPUT = "/api/engine/browser/output";
    private static final String PAGE = "11111111-1111-4111-8111-111111111111";
    private static final String TASK = "22222222-2222-4222-8222-222222222222";

    private final List<String> calls = new ArrayList<>();
    private boolean current = true;

    @Test
    void givesThePageItsCommands() throws Exception {
        mockMvc(connected())
                .perform(json(COMMANDS, "{\"page\":\"" + PAGE + "\",\"task\":null}"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.task").value(TASK))
                .andExpect(jsonPath("$.commands[0]").value("uci"))
                .andExpect(jsonPath("$.replaced").value(false));
    }

    @Test
    void takesTheEnginesLinesAndSaysWhenTheTaskHasEnded() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(json(OUTPUT, output("\"uciok\""))).andExpect(status().isNoContent());
        current = false;
        mockMvc.perform(json(OUTPUT, output("\"uciok\"")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("engine_task_ended"));
        assertThat(calls).containsExactly("report [uciok]", "report [uciok]");
    }

    @ParameterizedTest
    @ValueSource(strings = {COMMANDS, OUTPUT})
    void refusesOtherOriginsAndUnknownCallers(String path) throws Exception {
        String body = path.equals(OUTPUT) ? output("\"uciok\"") : "{\"page\":\"" + PAGE + "\"}";
        mockMvc(connected())
                .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body)
                        .header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());
        mockMvc(sealed -> LichessSessionAuthorization.disconnected(false))
                .perform(json(path, body))
                .andExpect(status().isUnauthorized());
        assertThat(calls).isEmpty();
    }

    @Test
    void refusesAnythingButIdsAndPlainLines() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        for (String body : List.of("{}", "{\"page\":\"me\"}", "{\"page\":\"" + PAGE + "\",\"task\":\"x\"}")) {
            mockMvc.perform(json(COMMANDS, body)).andExpect(status().isBadRequest());
        }
        String longLine = "\"" + "x".repeat(BrowserEngine.MAX_LINE_LENGTH + 1) + "\"";
        String manyLines = String.join(",", java.util.Collections.nCopies(BrowserEngine.MAX_LINES + 1, "\"x\""));
        for (String lines : List.of("", "null", "\"a\\nb\"", "\"\\u0000end\"", "\"caf\\u00e9\"", longLine, manyLines)) {
            mockMvc.perform(json(OUTPUT, output(lines))).andExpect(status().isBadRequest());
        }
        assertThat(calls).isEmpty();
    }

    private static String output(String lines) {
        return "{\"page\":\"" + PAGE + "\",\"task\":\"" + TASK + "\",\"lines\":[" + lines + "]}";
    }

    private static MockHttpServletRequestBuilder json(String path, String body) {
        return post(path).contentType(MediaType.APPLICATION_JSON).content(body).header("Origin", "http://127.0.0.1:8080");
    }

    private MockMvc mockMvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new BrowserEngineController(authorizer, new BrowserEngine() {
            @Override
            public Work next(String page, String running) {
                calls.add("next");
                return new Work(TASK, List.of("uci"), false);
            }

            @Override
            public boolean report(String page, String task, List<String> lines) {
                calls.add("report " + lines);
                return current;
            }
        })).build();
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    }
}
