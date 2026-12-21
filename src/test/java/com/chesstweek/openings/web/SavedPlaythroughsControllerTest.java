package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.games.api.SavedPlaythroughs;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SavedPlaythroughsControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String BF4 = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";
    private static final String AFTER_C5 = "rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3";

    private final Map<Long, SavedPlaythroughs.Saved> stored = new LinkedHashMap<>();
    private final List<String> authorizations = new ArrayList<>();

    @Test
    void savesTheCheckedLineAndOpensItWithRebuiltMoves() throws Exception {
        MockMvc mvc = mvc();
        mvc.perform(post("/api/playthroughs").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body("London System", line())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(1));

        SavedPlaythroughs.Saved saved = stored.get(1L);
        assertThat(saved.summary().plies()).isEqualTo(2);
        assertThat(saved.summary().mistakes()).isEqualTo(1);
        assertThat(saved.summary().startFen()).isEqualTo(BF4);
        // Only checked fields are kept: no SAN or positions from the browser.
        assertThat(saved.movesJson()).doesNotContain("\"san\":\"forged\"");

        mvc.perform(get("/api/playthroughs").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.playthroughs[0].title").value("London System"))
                .andExpect(jsonPath("$.playthroughs[0].mistakes").value(1));
        mvc.perform(get("/api/playthroughs/1").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.playthrough.ownerSide").value("black"))
                .andExpect(jsonPath("$.moves[0].move.san").value("c5"))
                .andExpect(jsonPath("$.moves[0].move.fen").value(AFTER_C5))
                .andExpect(jsonPath("$.moves[0].by").value("owner"))
                .andExpect(jsonPath("$.moves[0].judgement.label").value("mistake"))
                .andExpect(jsonPath("$.moves[0].judgement.bestLine[0].san").value("Nf6"))
                .andExpect(jsonPath("$.moves[0].judgement.answerLine[0].san").value("dxc5"))
                .andExpect(jsonPath("$.moves[0].judgement.ending").value("none"))
                .andExpect(jsonPath("$.moves[0].judgement.review.bestMoveSan").value("Nf6"))
                .andExpect(jsonPath("$.moves[1].by").value("other"))
                .andExpect(jsonPath("$.moves[1].reply.san").value("dxc5"))
                .andExpect(jsonPath("$.moves[1].reply.source").value("stockfish"))
                .andExpect(jsonPath("$.moves[1].reply.ending").value("none"))
                .andExpect(jsonPath("$.moves[1].theory").value(false));

        mvc.perform(put("/api/playthroughs/1").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body(null, line())))
                .andExpect(status().isOk());
        assertThat(stored.get(1L).summary().title()).isNull();
        mvc.perform(delete("/api/playthroughs/1").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/playthroughs/1").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("playthrough_not_found"));
        mvc.perform(put("/api/playthroughs/1").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body(null, line())))
                .andExpect(status().isNotFound());
    }

    @Test
    void treatsAStoredValueTheResponseCannotCarryAsALineThatCannotBeOpened() throws Exception {
        MockMvc mvc = mvc();
        mvc.perform(post("/api/playthroughs").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body("London System", line())))
                .andExpect(status().isCreated());
        SavedPlaythroughs.Saved saved = stored.get(1L);
        assertThat(saved.movesJson()).contains("\"label\":\"mistake\"");
        stored.put(1L, new SavedPlaythroughs.Saved(
                saved.summary(), saved.movesJson().replace("\"label\":\"mistake\"", "\"label\":\"MISTAKE\"")));

        mvc.perform(get("/api/playthroughs/1").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("playthrough_not_found"));
    }

    @Test
    void refusesAnyLineThatDoesNotCheckBeforeTheSession() throws Exception {
        MockMvc mvc = mvc();
        String[] invalid = {
            body("London System", "[]"),
            body("Bad\u0007title", line()),
            body("London System", "[" + ownerMove("e2e4", "c7c5", "mistake") + "]"),
            // An owner move without its judgement, and a reply where the owner moves.
            body("London System", "[{\"uci\":\"c7c5\",\"by\":\"owner\",\"theory\":true,\"lichessFailed\":false}]"),
            body("London System", "[" + reply("c7c5") + "]"),
            // The finding must belong to the move, and the labels must agree.
            body("London System", "[" + ownerMove("c7c5", "g8f6", "mistake") + "]"),
            body("London System", "[" + ownerMove("c7c5", "c7c5", "mistake", "blunder") + "]"),
            body("London System", "[" + ownerMove("c7c5", "c7c5", "awful") + "]"),
        };
        for (String content : invalid) {
            mvc.perform(post("/api/playthroughs").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(content))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/playthroughs").cookie(SESSION)
                        .contentType(MediaType.APPLICATION_JSON).content(body("London System", line())))
                .andExpect(status().isForbidden());
        assertThat(authorizations).isEmpty();
        assertThat(stored).isEmpty();
    }

    private String line() {
        return "[" + ownerMove("c7c5", "c7c5", "mistake") + "," + reply("d4c5") + "]";
    }

    private static String body(String title, String moves) {
        return "{\"title\":" + (title == null ? "null" : "\"" + title + "\"")
                + ",\"startFen\":\"" + BF4 + "\",\"ownerSide\":\"black\",\"moves\":" + moves + "}";
    }

    /** The owner's move {@code uci} with a judgement whose Game Review finding is for {@code reviewed}. */
    private static String ownerMove(String uci, String reviewed, String label) {
        return ownerMove(uci, reviewed, label, label);
    }

    /** As above, with the finding labelled {@code reviewLabel}. */
    private static String ownerMove(String uci, String reviewed, String label, String reviewLabel) {
        return "{\"uci\":\"" + uci + "\",\"by\":\"owner\",\"san\":\"forged\",\"theory\":true,\"lichessFailed\":false,"
                + "\"judgement\":{\"playedBest\":false,\"label\":\"" + label + "\",\"mateEvent\":\"none\","
                + "\"lossPercentagePoints\":20.0,\"whiteExpectedBefore\":1000,\"whiteExpectedAfter\":1400,"
                + "\"scoreBefore\":{\"centipawns\":-20,\"mate\":null},\"bestLine\":[\"g8f6\",\"e2e3\"],"
                + "\"scoreAfter\":{\"centipawns\":80,\"mate\":null},\"answerLine\":[\"d4c5\"],"
                + "\"review\":{\"ply\":4,\"san\":\"c5\",\"uci\":\"" + reviewed + "\",\"fenBefore\":\"" + BF4 + "\","
                + "\"phase\":\"opening\",\"pass\":\"quick\",\"label\":\"" + reviewLabel + "\",\"mateEvent\":\"none\","
                + "\"playedBest\":false,\"bestMove\":\"g8f6\",\"bestMoveSan\":\"Nf6\",\"expectedBefore\":1000,"
                + "\"expectedAfter\":600,\"loss\":400,\"afterTerminal\":\"none\",\"before\":[],\"after\":[],"
                + "\"tactics\":[],\"positional\":null,\"onlyMove\":null}}}";
    }

    private static String reply(String uci) {
        return "{\"uci\":\"" + uci + "\",\"by\":\"other\",\"theory\":false,\"lichessFailed\":false,"
                + "\"reply\":{\"source\":\"stockfish\",\"games\":null,"
                + "\"evaluation\":{\"whiteExpected\":1400,\"centipawns\":80,\"mate\":null}}}";
    }

    private MockMvc mvc() {
        LichessSessionAuthorizer authorizer = sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
        SavedPlaythroughs store = new SavedPlaythroughs() {
            @Override
            public Optional<Long> save(String accountId, Draft draft) {
                long id = stored.size() + 1;
                stored.put(id, saved(id, draft));
                return Optional.of(id);
            }

            @Override
            public boolean replace(String accountId, long id, Draft draft) {
                if (!stored.containsKey(id)) {
                    return false;
                }
                stored.put(id, saved(id, draft));
                return true;
            }

            @Override
            public List<Summary> list(String accountId) {
                return stored.values().stream().map(Saved::summary).toList();
            }

            @Override
            public Optional<Saved> find(String accountId, long id) {
                return Optional.ofNullable(stored.get(id));
            }

            @Override
            public boolean delete(String accountId, long id) {
                return stored.remove(id) != null;
            }
        };
        return MockMvcBuilders.standaloneSetup(new SavedPlaythroughsController(authorizer, store)).build();
    }

    private static SavedPlaythroughs.Saved saved(long id, SavedPlaythroughs.Draft draft) {
        return new SavedPlaythroughs.Saved(new SavedPlaythroughs.Summary(
                id, draft.title(), draft.startFen(), draft.ownerSide(), draft.plies(), draft.inaccuracies(),
                draft.mistakes(), draft.blunders(), Instant.parse("2026-12-01T20:00:00Z")), draft.movesJson());
    }
}
