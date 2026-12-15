package com.chesstweek.practice.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.practice.api.ThinkingGuideLines;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ThinkingGuideControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    private static final ExplorerPosition END = ExplorerPosition
            .parse("rnbqk2r/ppppppbp/5np1/8/8/5NP1/PPPPPPBP/RNBQ1RK1 b kq - 3 4").orElseThrow();
    private static final ExplorerPosition NF3 = ExplorerPosition
            .parse("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1").orElseThrow();
    private static final ThinkingGuideLines.KeptLine LINE = new ThinkingGuideLines.KeptLine(
            7, ThinkingGuideLines.Card.OPENING_READINESS, ThinkingGuideLines.Side.WHITE,
            List.of(new ThinkingGuideLines.Move("g1f3", "Nf3", NF3), new ThinkingGuideLines.Move("e1g1", "O-O", END)),
            0, END, Instant.parse("2026-12-10T10:00:00Z"));

    @Test
    void listsTheLinesKeptFromACardAndTheCounts() throws Exception {
        var lines = new FakeLines();
        MockMvc mvc = mvc(CONNECTED, lines);

        mvc.perform(get("/api/training/thinking-guide/lines").param("card", "opening-readiness").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[0].id").value(7))
                .andExpect(jsonPath("$.lines[0].card").value("opening-readiness"))
                .andExpect(jsonPath("$.lines[0].side").value("white"))
                .andExpect(jsonPath("$.lines[0].moves[1].san").value("O-O"))
                .andExpect(jsonPath("$.lines[0].moves[0].fen").value(NF3.fen()))
                .andExpect(jsonPath("$.lines[0].fen").value(END.fen()));
        mvc.perform(get("/api/training/thinking-guide/counts").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.opening-readiness").value(1))
                .andExpect(jsonPath("$.counts.active-middlegame").value(0));
        mvc.perform(get("/api/training/thinking-guide/lines").param("card", "conversion-and-endgame").cookie(SESSION))
                .andExpect(status().isBadRequest());
        assertThat(lines.calls).containsExactly("lines owner-id OPENING_READINESS", "counts owner-id");
    }

    @Test
    void keepsALineAndMapsEachRefusal() throws Exception {
        var lines = new FakeLines();
        MockMvc mvc = mvc(CONNECTED, lines);
        String first = "{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[\"g1f3\",\"e1g1\"]}";
        String next = "{\"card\":\"active-middlegame\",\"from\":7,\"moves\":[\"d7d6\",\"d2d4\"]}";

        mvc.perform(keep(first)).andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(7));
        lines.result = new ThinkingGuideLines.FromNotFound();
        mvc.perform(keep(next)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("guide_line_not_found"));
        lines.result = new ThinkingGuideLines.NotEnded();
        mvc.perform(keep(next)).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.error").value("guide_line_not_ended"));
        lines.result = new ThinkingGuideLines.TooMany();
        mvc.perform(keep(next)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("too_many_guide_lines"));
        assertThat(lines.calls).containsExactly(
                "keep owner-id OPENING_READINESS WHITE null [g1f3, e1g1]",
                "keep owner-id ACTIVE_MIDDLEGAME null 7 [d7d6, d2d4]",
                "keep owner-id ACTIVE_MIDDLEGAME null 7 [d7d6, d2d4]",
                "keep owner-id ACTIVE_MIDDLEGAME null 7 [d7d6, d2d4]");
    }

    @Test
    void refusesMalformedRequestsBeforeTheSession() throws Exception {
        LichessSessionAuthorizer never = sealed -> {
            throw new AssertionError("The session must not be checked");
        };
        var lines = new FakeLines();
        MockMvc mvc = mvc(never, lines);
        for (String body : List.of(
                "{}",
                "{\"card\":\"conversion-and-endgame\",\"side\":\"white\",\"moves\":[\"e2e4\"]}",
                "{\"card\":\"opening-readiness\",\"moves\":[\"e2e4\"]}",
                "{\"card\":\"opening-readiness\",\"side\":\"red\",\"moves\":[\"e2e4\"]}",
                "{\"card\":\"opening-readiness\",\"side\":\"white\",\"from\":3,\"moves\":[\"e2e4\"]}",
                "{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[]}",
                "{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[\"e2-e4\"]}",
                "{\"card\":\"active-middlegame\",\"moves\":[\"e2e4\"]}",
                "{\"card\":\"active-middlegame\",\"from\":0,\"moves\":[\"e2e4\"]}",
                "{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[" + "\"e2e4\",".repeat(200) + "\"e2e4\"]}")) {
            mvc.perform(keep(body)).andExpect(status().isBadRequest());
        }
        mvc.perform(delete("/api/training/thinking-guide/lines/abc").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());
        // Another site cannot keep or remove a line.
        mvc.perform(post("/api/training/thinking-guide/lines").cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[\"e2e4\"]}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/training/thinking-guide/lines/7").cookie(SESSION))
                .andExpect(status().isForbidden());
        assertThat(lines.calls).isEmpty();
    }

    @Test
    void removesOnlyTheAccountsOwnLine() throws Exception {
        var lines = new FakeLines();
        MockMvc mvc = mvc(CONNECTED, lines);

        mvc.perform(delete("/api/training/thinking-guide/lines/7").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/training/thinking-guide/lines/8").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("guide_line_not_found"));
        assertThat(lines.calls).containsExactly("remove owner-id 7", "remove owner-id 8");
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(false);
        var lines = new FakeLines();
        MockMvc mvc = mvc(disconnected, lines);

        mvc.perform(get("/api/training/thinking-guide/counts")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/training/thinking-guide/lines").param("card", "opening-readiness"))
                .andExpect(status().isUnauthorized());
        mvc.perform(keep("{\"card\":\"opening-readiness\",\"side\":\"white\",\"moves\":[\"e2e4\"]}"))
                .andExpect(status().isUnauthorized());
        assertThat(lines.calls).isEmpty();
    }

    private static org.springframework.test.web.servlet.RequestBuilder keep(String body) {
        return post("/api/training/thinking-guide/lines").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static MockMvc mvc(LichessSessionAuthorizer authorizer, ThinkingGuideLines lines) {
        return MockMvcBuilders.standaloneSetup(new ThinkingGuideController(authorizer, lines)).build();
    }

    private static final class FakeLines implements ThinkingGuideLines {

        final List<String> calls = new ArrayList<>();
        KeepResult result = new Kept(LINE);

        @Override
        public KeepResult keep(String accountId, Card card, Side side, Long fromId, List<String> moves) {
            calls.add("keep " + accountId + " " + card + " " + side + " " + fromId + " " + moves);
            return result;
        }

        @Override
        public List<KeptLine> lines(String accountId, Card card) {
            calls.add("lines " + accountId + " " + card);
            return List.of(LINE);
        }

        @Override
        public Map<Card, Integer> counts(String accountId) {
            calls.add("counts " + accountId);
            Map<Card, Integer> counts = new EnumMap<>(Card.class);
            for (Card card : Card.values()) {
                counts.put(card, card == Card.OPENING_READINESS ? 1 : 0);
            }
            return counts;
        }

        @Override
        public boolean remove(String accountId, long id) {
            calls.add("remove " + accountId + " " + id);
            return id == 7;
        }
    }
}
