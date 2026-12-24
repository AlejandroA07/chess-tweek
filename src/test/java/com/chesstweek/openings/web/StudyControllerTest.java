package com.chesstweek.openings.web;

import java.time.Instant;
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
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerPosition;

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
    private static final Instant FETCHED = Instant.parse("2026-11-30T10:00:00Z");
    private static final String AFTER_BF4 = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private OpeningExplorer.Answer mastersFailure;
    private OpeningExplorer.GameAnswer gameAnswer = OpeningExplorer.GameAnswer.success(new OpeningExplorer.MastersGame(
            "AbCd1234",
            new OpeningExplorer.Player("Carlsen, Magnus", 2859, "GM"),
            new OpeningExplorer.Player("Giri, Anish", 2764, null),
            "1/2-1/2", 2023, "Tata Steel Masters",
            List.of("d2d4", "d7d5", "c1f4", "g8f6")));
    private PositionAnalysis.Result engineResult =
            new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("g8f6", "e2e3", "a1a8"), -25, null);

    @Test
    void returnsTheVariationItsMainLineAndItsMastersGames() throws Exception {
        mvc(connected()).perform(post("/api/study/variation").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"from\":null,\"moves\":[\"d2d4\",\"d7d5\",\"c1f4\"]}"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.variation[2].san").value("Bf4"))
                .andExpect(jsonPath("$.fen").value(AFTER_BF4))
                // The variation is named from its own moves; the main line's name is kept apart.
                .andExpect(jsonPath("$.opening.name").value("Queen's Pawn Game: Accelerated London System"))
                .andExpect(jsonPath("$.opening.eco").value("D00"))
                .andExpect(jsonPath("$.mainLineOpening.name").value("London System"))
                .andExpect(jsonPath("$.positionGames").value(500))
                .andExpect(jsonPath("$.mainLine[0].san").value("Nf6"))
                .andExpect(jsonPath("$.mainLine[0].games").value(300))
                .andExpect(jsonPath("$.mainLine.length()").value(1))
                .andExpect(jsonPath("$.ending").value("left_theory"))
                .andExpect(jsonPath("$.games[0].id").value("game0001"))
                .andExpect(jsonPath("$.games[0].white.title").value("GM"))
                .andExpect(jsonPath("$.stale").value(false))
                .andExpect(content().string(not(containsString("liu_token"))));

        assertThat(calls).containsExactly("masters " + AFTER_BF4, "masters "
                + "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3");
    }

    @Test
    void namesAnUnnamedPositionAfterTheDeepestNamedOneOnTheWayAndTheStartAsNone() throws Exception {
        // 1. d4 d5 2. Bf4 Nf6 is not in the table itself: the name of 1. d4 d5 2. Bf4 is kept.
        mvc(connected()).perform(variation("{\"moves\":[\"d2d4\",\"d7d5\",\"c1f4\",\"g8f6\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opening.name").value("Queen's Pawn Game: Accelerated London System"));
        mvc(connected()).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opening").doesNotExist());
    }

    @Test
    void reportsLichessFailuresOfTheVariationsOwnPosition() throws Exception {
        mastersFailure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.RATE_LIMITED, 75L);
        mvc(connected()).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "75"))
                .andExpect(jsonPath("$.error").value("lichess_rate_limited"));

        mastersFailure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAUTHORIZED, null);
        mvc(connected()).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("lichess_explorer_refused"));
    }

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
    void returnsAMastersGameWithItsPositions() throws Exception {
        mvc(connected()).perform(post("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.white.name").value("Carlsen, Magnus"))
                .andExpect(jsonPath("$.result").value("1/2-1/2"))
                .andExpect(jsonPath("$.event").value("Tata Steel Masters"))
                .andExpect(jsonPath("$.moves[2].san").value("Bf4"))
                .andExpect(jsonPath("$.moves[2].fen").value(AFTER_BF4))
                .andExpect(jsonPath("$.totalPlies").value(4));

        gameAnswer = OpeningExplorer.GameAnswer.failed(OpeningExplorer.GameAnswer.Status.NOT_FOUND, null);
        mvc(connected()).perform(post("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("masters_game_not_found"));

        gameAnswer = OpeningExplorer.GameAnswer.failed(OpeningExplorer.GameAnswer.Status.RATE_LIMITED, 40L);
        mvc(connected()).perform(post("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "40"));
    }

    @Test
    void acceptsOnlySameOriginPostsAndValidatesBeforeTheSession() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(post("/api/study/variation").cookie(SESSION).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"moves\":[]}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isMethodNotAllowed());

        String[] invalidVariations = {
            "{\"moves\":[\"e2e5\"]}",
            "{\"moves\":[\"e2e4; drop\"]}",
            "{\"from\":\"not a fen\",\"moves\":[]}",
            "{}",
            "{\"moves\":[" + "\"g1f3\",\"g8f6\",\"f3g1\",\"f6g8\",".repeat(51) + "\"g1f3\"]}",
        };
        for (String body : invalidVariations) {
            mvc.perform(variation(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_study_request"));
        }
        mvc.perform(post("/api/study/engine-line").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fen\":\"8/8/8/8/8/8/8/8 w - - 0 1\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/study/masters-games/abc").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());

        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();
    }

    @Test
    void studiesAVariationAndAMastersGameWithTheLocalProfileAlone() throws Exception {
        // The Masters explorer answers without a login, so Lichess is not needed (owner decision 19).
        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isOk());
        assertThat(calls).first().asString().startsWith("masters ");
        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(post("/api/study/masters-games/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
        assertThat(calls).contains("game AbCd1234");
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        mvc(sealed -> LichessSessionAuthorization.disconnected(true)).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"))
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        mvc(sealed -> LichessSessionAuthorization.unavailable()).perform(variation("{\"moves\":[]}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));
        assertThat(calls).isEmpty();
    }

    private static MockHttpServletRequestBuilder variation(String body) {
        return post("/api/study/variation").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        OpeningExplorer explorer = new OpeningExplorer() {
            @Override
            public Answer masters(ExplorerPosition position) {
                calls.add("masters " + position.fen());
                if (mastersFailure != null) {
                    return mastersFailure;
                }
                boolean variationEnd = position.fen().equals(AFTER_BF4);
                List<NextMove> moves = variationEnd
                        ? List.of(new NextMove("g8f6", "Nf6", 2500, new Results(300, 0, 0), null))
                        : List.of(new NextMove("e2e3", "e3", 2500, new Results(1, 0, 0), null));
                return Answer.success(new Statistics(
                        variationEnd ? new Opening("D02", "London System") : null,
                        new Results(variationEnd ? 500 : 300, 0, 0),
                        moves,
                        List.of(new TopGame("game0001", "g8f6", new Player("Carlsen, Magnus", 2859, "GM"),
                                new Player("Giri, Anish", 2764, null), null, 2023)),
                        FETCHED,
                        false));
            }

            @Override
            public Answer lichess(String accessToken, ExplorerPosition position, Set<Speed> speeds,
                    Set<RatingGroup> ratings) {
                throw new AssertionError("Only Masters is asked");
            }

            @Override
            public GameAnswer mastersGame(String gameId) {
                calls.add("game " + gameId);
                return gameAnswer;
            }
        };
        PositionAnalysis engine = (position, depth) -> {
            calls.add("engine " + depth + " " + position.fen());
            return engineResult;
        };
        return MockMvcBuilders.standaloneSetup(new StudyController(authorizer, explorer, engine)).build();
    }
}
