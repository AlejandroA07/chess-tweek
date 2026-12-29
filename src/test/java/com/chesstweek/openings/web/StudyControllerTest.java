package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class StudyControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String AFTER_BF4 = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private PositionAnalysis.Result engineResult =
            new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("g8f6", "e2e3", "a1a8"), -25, null);

    @Test
    void returnsStockfishsLegalContinuationWithTheScoreFromWhitesSide() throws Exception {
        mvc(connected()).perform(post("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moves.length()").value(2))
                .andExpect(jsonPath("$.moves[0].san").value("Nf6"))
                .andExpect(jsonPath("$.moves[1].san").value("e3"))
                .andExpect(jsonPath("$.centipawns").value(-25))
                .andExpect(jsonPath("$.mate").isEmpty());

        assertThat(calls).containsExactly("engine DEEP " + AFTER_BF4);
    }

    @Test
    void namesEachEngineProblem() throws Exception {
        String[][] cases = {
            {"NO_PROFILE", "409", "engine_profile_missing"},
            {"PROFILE_OUTDATED", "409", "engine_profile_outdated"},
            {"ENGINE_BUSY", "503", "engine_busy"},
            {"ENGINE_UNAVAILABLE", "503", "engine_unavailable"},
            {"FAILED", "503", "engine_failed"},
        };
        for (String[] item : cases) {
            engineResult = PositionAnalysis.Result.failed(PositionAnalysis.Status.valueOf(item[0]));
            mvc(connected()).perform(post("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                    .andExpect(status().is(Integer.parseInt(item[1])))
                    .andExpect(jsonPath("$.error").value(item[2]));
        }
        engineResult = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a1a8"), 0, null);
        mvc(connected()).perform(post("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("engine_failed"));
    }

    @Test
    void acceptsOnlySameOriginPostsAndValidatesBeforeTheSession() throws Exception {
        MockMvc mvc = mvc(connected());
        String body = "{\"fen\":\"" + AFTER_BF4 + "\"}";
        mvc.perform(post("/api/study/engine-line").cookie(SESSION).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/study/engine-line").cookie(SESSION).header("Origin", "https://example.com")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isMethodNotAllowed());
        for (String invalid : List.of("{\"fen\":\"8/8/8/8/8/8/8/8 w - - 0 1\"}", "{\"fen\":\"not a fen\"}", "{}")) {
            mvc.perform(engineLine(invalid))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_study_request"));
        }

        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();
    }

    @Test
    void needsTheAccountButNotLichess() throws Exception {
        String body = "{\"fen\":\"" + AFTER_BF4 + "\"}";
        mvc(sealed -> LichessSessionAuthorization.disconnected(true)).perform(engineLine(body))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"))
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        mvc(sealed -> LichessSessionAuthorization.unavailable()).perform(engineLine(body))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));
        assertThat(calls).isEmpty();
        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(engineLine(body))
                .andExpect(status().isOk());
    }

    private static MockHttpServletRequestBuilder engineLine(String body) {
        return post("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        PositionAnalysis engine = (position, depth) -> {
            calls.add("engine " + depth + " " + position.fen());
            return engineResult;
        };
        return MockMvcBuilders.standaloneSetup(new StudyController(authorizer, engine)).build();
    }
}
