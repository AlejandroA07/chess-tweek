package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.Repertoires.RepertoireException;
import com.chesstweek.openings.api.Repertoires;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RepertoireControllerTest {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");

    @Test
    void listsAndShowsTheAccountsRepertoires() throws Exception {
        var repertoires = new FakeRepertoires();
        MockMvc mvc = mvc(CONNECTED, repertoires);

        mvc.perform(get("/api/repertoires").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.limit").value(50))
                .andExpect(jsonPath("$.repertoires[0].name").value("London System"))
                .andExpect(jsonPath("$.repertoires[0].color").value("white"));
        mvc.perform(get("/api/repertoires/7").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repertoire.id").value(7))
                .andExpect(jsonPath("$.moves[0].san").value("d4"))
                .andExpect(jsonPath("$.moves[0].ownerMove").value(true));
        mvc.perform(get("/api/repertoires/8").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("repertoire_not_found"));
        mvc.perform(get("/api/repertoires/0").cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/repertoires/abc").cookie(SESSION)).andExpect(status().isBadRequest());
        assertThat(repertoires.calls).containsExactly("list owner-id", "detail owner-id 7", "detail owner-id 8");
    }

    @Test
    void writesOnlyFromTheAppWithValidInputAndNamesEachRefusal() throws Exception {
        var repertoires = new FakeRepertoires();
        MockMvc mvc = mvc(CONNECTED, repertoires);

        mvc.perform(post("/api/repertoires").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Scandi\",\"color\":\"black\",\"subname\":\"blitz\",\"note\":\"\",\"startMoves\":[\"e2e4\"],\"moves\":[\"d7d5\"]}"))
                .andExpect(status().isCreated());
        mvc.perform(put("/api/repertoires/7").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"London\",\"subname\":\"\",\"note\":\"\",\"coverageTarget\":500}"))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/repertoires/7").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        assertThat(repertoires.calls).containsExactly(
                "create owner-id Scandi (blitz) BLACK [e2e4] [d7d5]",
                "update owner-id 7 London 500",
                "delete owner-id 7");

        repertoires.calls.clear();
        mvc.perform(put("/api/repertoires/7").cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"London\",\"subname\":\"\",\"note\":\"\",\"coverageTarget\":500}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/repertoires/7").cookie(SESSION)).andExpect(status().isForbidden());
        for (String body : List.of(
                "{\"name\":\"\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"" + "x".repeat(161) + "\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"bell\\u0007\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"A\",\"color\":\"green\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"A\",\"color\":\"white\",\"startMoves\":[\"e2e9\"],\"subname\":\"\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"A\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[\"e2e9\"]}",
                "{\"name\":\"A\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"" + "x".repeat(81) + "\",\"note\":\"\",\"moves\":[]}",
                "{\"name\":\"A\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"" + "x".repeat(4001) + "\",\"moves\":[]}",
                "{\"name\":\"A\",\"color\":\"white\"}")) {
            mvc.perform(post("/api/repertoires").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(put("/api/repertoires/7").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"London\",\"subname\":\"\",\"note\":\"\",\"coverageTarget\":0}"))
                .andExpect(status().isBadRequest());
        assertThat(repertoires.calls).isEmpty();

        // PGN import is gone (owner decision, 2026-12-06).
        mvc.perform(post("/api/repertoires/7/import").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"pgn\":\"1. d4 *\"}"))
                .andExpect(status().isNotFound());
        assertThat(repertoires.calls).isEmpty();

        repertoires.refusal = RepertoireException.Reason.NAME_TAKEN;
        mvc.perform(post("/api/repertoires").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"London System\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("repertoire_name_taken"));
        repertoires.refusal = RepertoireException.Reason.NOT_FOUND;
        mvc.perform(delete("/api/repertoires/9").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound());
    }

    @Test
    void savesAndDeletesMovesOnlyFromTheAppWithALegalShape() throws Exception {
        var repertoires = new FakeRepertoires();
        MockMvc mvc = mvc(CONNECTED, repertoires);

        mvc.perform(post("/api/repertoires/7/moves").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"line\":[\"d2d4\",\"d7d5\"],\"replace\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moves[0].san").value("d4"));
        mvc.perform(delete("/api/repertoires/7/moves").param("line", "d2d4,d7d5").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
        assertThat(repertoires.calls).containsExactly(
                "add owner-id 7 [d2d4, d7d5] true", "remove owner-id 7 [d2d4, d7d5]");

        repertoires.calls.clear();
        mvc.perform(post("/api/repertoires/7/moves").cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"line\":[\"d2d4\"],\"replace\":false}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/repertoires/7/moves").param("line", "d2d4").cookie(SESSION)).andExpect(status().isForbidden());
        for (String body : List.of("{}", "{\"line\":[]}", "{\"line\":[\"d2d9\"]}", "{\"line\":[null]}",
                "{\"line\":[" + "\"d2d4\",".repeat(200) + "\"d2d4\"]}")) {
            mvc.perform(post("/api/repertoires/7/moves").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        for (String line : List.of("", "d2d9", "d2d4,", "d2d4,".repeat(300) + "d2d4")) {
            mvc.perform(delete("/api/repertoires/7/moves").param("line", line).cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().isBadRequest());
        }
        assertThat(repertoires.calls).isEmpty();

        repertoires.refusal = RepertoireException.Reason.MOVE_CONFLICT;
        mvc.perform(post("/api/repertoires/7/moves").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"line\":[\"d2d4\"],\"replace\":false}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("repertoire_move_conflict"));
    }

    @Test
    void exportsAPgnFileAndChecksCoverageWithTheTokenOnTheServerOnly() throws Exception {
        var repertoires = new FakeRepertoires();
        MockMvc mvc = mvc(CONNECTED, repertoires);

        mvc.perform(get("/api/repertoires/7/export").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"repertoire-7.pgn\""))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().string("1. d4 *\n"));
        mvc.perform(get("/api/repertoires/7/coverage").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coveredPercent").value(71))
                .andExpect(jsonPath("$.stop").value("rate_limited"))
                .andExpect(jsonPath("$.retryAfterSeconds").value(60))
                .andExpect(jsonPath("$.gaps[0].kind").value("reply"))
                .andExpect(jsonPath("$.gaps[0].path[0]").value("d2d4"))
                .andExpect(jsonPath("$.gaps[0].afterSan").value("d4"))
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("liu_token"))));
        assertThat(repertoires.calls).containsExactly("export owner-id 7", "coverage owner-id 7 liu_token");
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(false);
        var repertoires = new FakeRepertoires();
        MockMvc mvc = mvc(disconnected, repertoires);

        mvc.perform(get("/api/repertoires")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/repertoires/7")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/repertoires/7/export")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/repertoires/7/coverage")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/repertoires").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"A\",\"color\":\"white\",\"startMoves\":[],\"subname\":\"\",\"note\":\"\",\"moves\":[]}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/repertoires/7/moves").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"line\":[\"d2d4\"],\"replace\":false}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/repertoires/7/moves").param("line", "d2d4").header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());
        assertThat(repertoires.calls).isEmpty();

        LichessSessionAuthorizer unavailable = sealed -> LichessSessionAuthorization.unavailable();
        mvc(unavailable, repertoires).perform(get("/api/repertoires/7/coverage").cookie(SESSION))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));
    }

    private static MockMvc mvc(LichessSessionAuthorizer authorizer, Repertoires repertoires) {
        return MockMvcBuilders.standaloneSetup(new RepertoireController(authorizer, repertoires)).build();
    }

    private static final class FakeRepertoires implements Repertoires {

        private final List<String> calls = new ArrayList<>();
        private RepertoireException.Reason refusal;

        private static Summary summary(long id) {
            return new Summary(id, "London System", "", "", Color.WHITE, List.of(), 1, 1000, Instant.parse("2026-12-05T12:00:00Z"));
        }

        private static Detail detail(long id) {
            return new Detail(summary(id), START, List.of(), List.of(
                    new Move(START, "d2d4", "d4", "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1", true)));
        }

        private void refuse() {
            if (refusal != null) {
                throw new RepertoireException(refusal);
            }
        }

        @Override
        public List<Summary> list(String accountId) {
            calls.add("list " + accountId);
            return List.of(summary(7));
        }

        @Override
        public Optional<Detail> detail(String accountId, long id) {
            calls.add("detail " + accountId + " " + id);
            return id == 7 ? Optional.of(detail(id)) : Optional.empty();
        }

        @Override
        public Detail create(String accountId, Title title, Color color, List<String> startUci, List<String> line) {
            refuse();
            calls.add("create " + accountId + " " + Repertoires.label(title.name(), title.subname()) + " " + color
                    + " " + startUci + " " + line);
            return detail(7);
        }

        @Override
        public Detail addLine(String accountId, long id, List<String> line, boolean replace) {
            refuse();
            calls.add("add " + accountId + " " + id + " " + line + " " + replace);
            return detail(id);
        }

        @Override
        public Detail removeMove(String accountId, long id, List<String> line) {
            refuse();
            calls.add("remove " + accountId + " " + id + " " + line);
            return detail(id);
        }

        @Override
        public Detail update(String accountId, long id, Title title, long coverageTarget) {
            refuse();
            calls.add("update " + accountId + " " + id + " " + title.name() + " " + coverageTarget);
            return detail(id);
        }

        @Override
        public void delete(String accountId, long id) {
            refuse();
            calls.add("delete " + accountId + " " + id);
        }

        @Override
        public Optional<String> exportPgn(String accountId, long id) {
            calls.add("export " + accountId + " " + id);
            return Optional.of("1. d4 *\n");
        }

        @Override
        public Coverage coverage(String accountId, long id, String accessToken) {
            calls.add("coverage " + accountId + " " + id + " " + accessToken);
            return new Coverage(1000, 100_000, 71, CoverageStop.RATE_LIMITED, 60L, 3, List.of(
                    new Gap(GapKind.REPLY, List.of("d2d4"), START, "d4", "e7e6", "e6", 9_000)));
        }
    }
}
