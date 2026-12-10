package com.chesstweek.composition.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.gamereview.AutomaticAnalysis;
import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AutomaticAnalysisControllerTest {

    private static final jakarta.servlet.http.Cookie SESSION =
            new jakarta.servlet.http.Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String ORIGIN = "http://127.0.0.1:8080";

    private final FakeAutomaticAnalysis automatic = new FakeAutomaticAnalysis();

    @Test
    void reportsTheAccountsRunWithItsCurrentGameAndProgress() throws Exception {
        automatic.status = new AutomaticAnalysis.Status(
                AutomaticAnalysis.State.ANALYZING, 340, 12, 1,
                new GameRef(GameRef.Source.CHESSCOM, "123456789"), GameAnalysis.Pass.DEEP, 3, 7,
                null, null, null);

        mockMvc(connected())
                .perform(get("/api/analysis/automatic").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.state").value("analyzing"))
                .andExpect(jsonPath("$.eligible").value(340))
                .andExpect(jsonPath("$.analyzed").value(12))
                .andExpect(jsonPath("$.skipped").value(1))
                .andExpect(jsonPath("$.currentSource").value("chesscom"))
                .andExpect(jsonPath("$.currentGameId").value("123456789"))
                .andExpect(jsonPath("$.pass").value("deep"))
                .andExpect(jsonPath("$.judged").value(3))
                .andExpect(jsonPath("$.total").value(7))
                .andExpect(jsonPath("$.waitReason").isEmpty())
                .andExpect(jsonPath("$.problem").isEmpty());

        assertThat(automatic.calls).containsExactly("status owner-id");
    }

    @Test
    void reportsWaitingAndHaltedRuns() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        automatic.status = new AutomaticAnalysis.Status(
                AutomaticAnalysis.State.WAITING, 5, 1, 0, null, null, 0, 0,
                AutomaticAnalysis.WaitReason.OWNER_USING_ENGINE,
                Instant.parse("2026-12-11T10:03:00Z"), null);
        mockMvc.perform(get("/api/analysis/automatic").cookie(SESSION))
                .andExpect(jsonPath("$.state").value("waiting"))
                .andExpect(jsonPath("$.waitReason").value("owner_using_engine"))
                .andExpect(jsonPath("$.resumesAt").value("2026-12-11T10:03:00Z"))
                .andExpect(jsonPath("$.currentGameId").isEmpty());

        automatic.status = new AutomaticAnalysis.Status(
                AutomaticAnalysis.State.HALTED, 5, 1, 0, null, null, 0, 0, null, null,
                AutomaticAnalysis.Problem.NO_PROFILE);
        mockMvc.perform(get("/api/analysis/automatic").cookie(SESSION))
                .andExpect(jsonPath("$.state").value("halted"))
                .andExpect(jsonPath("$.problem").value("no_profile"));
    }

    @Test
    void startsAndStopsTheConnectedAccountsRun() throws Exception {
        MockMvc mockMvc = mockMvc(connected());

        mockMvc.perform(post("/api/analysis/automatic/start").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("off"));
        mockMvc.perform(post("/api/analysis/automatic/stop").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());

        assertThat(automatic.calls).containsExactly(
                "start owner-id", "status owner-id", "stop owner-id", "status owner-id");
    }

    @Test
    void anotherAccountsRunIsAConflict() throws Exception {
        automatic.startOutcome = AutomaticAnalysis.StartOutcome.BUSY;

        mockMvc(connected())
                .perform(post("/api/analysis/automatic/start").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("automatic_analysis_busy"));
    }

    @Test
    void refusesCrossOriginChangesBeforeAuthorizing() throws Exception {
        var authorizations = new ArrayList<String>();
        MockMvc mockMvc = mockMvc(sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        });

        mockMvc.perform(post("/api/analysis/automatic/start")
                        .cookie(SESSION).header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/analysis/automatic/stop").cookie(SESSION))
                .andExpect(status().isForbidden());

        assertThat(authorizations).isEmpty();
        assertThat(automatic.calls).isEmpty();
    }

    @Test
    void deniesDisconnectedOrUnavailableSessionsBeforeTouchingTheRun() throws Exception {
        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(true));
        disconnected.perform(post("/api/analysis/automatic/start").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"))
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        disconnected.perform(get("/api/analysis/automatic"))
                .andExpect(status().isUnauthorized());

        mockMvc(sealed -> LichessSessionAuthorization.unavailable())
                .perform(post("/api/analysis/automatic/stop").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));

        assertThat(automatic.calls).isEmpty();
    }

    @Test
    void aDatabaseFailureIsASafeError() throws Exception {
        automatic.statusFails = true;

        mockMvc(connected())
                .perform(get("/api/analysis/automatic").cookie(SESSION))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("analysis_unavailable"));
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    }

    private MockMvc mockMvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders
                .standaloneSetup(new AutomaticAnalysisController(authorizer, automatic))
                .build();
    }

    private static final class FakeAutomaticAnalysis implements AutomaticAnalysis {

        final List<String> calls = new ArrayList<>();
        StartOutcome startOutcome = StartOutcome.STARTED;
        Status status = new Status(State.OFF, 0, 0, 0, null, null, 0, 0, null, null, null);
        boolean statusFails;

        @Override
        public StartOutcome start(String accountId) {
            calls.add("start " + accountId);
            return startOutcome;
        }

        @Override
        public void stop(String accountId) {
            calls.add("stop " + accountId);
        }

        @Override
        public Status status(String accountId) {
            if (statusFails) {
                throw new DataAccessResourceFailureException("database locked");
            }
            calls.add("status " + accountId);
            return status;
        }
    }
}
