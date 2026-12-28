package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OpeningExplorerControllerTest {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_private_token_123");

    @Test
    void returnsLichessStatisticsWithoutExposingTheToken() throws Exception {
        var asked = new AtomicReference<String>();
        var explorer = new FakeExplorer() {
            @Override
            public Answer lichess(
                    String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
                asked.set(accessToken + " " + position.fen());
                return Answer.success(statistics());
            }
        };

        mvc(CONNECTED, explorer)
                .perform(get("/api/explorer/lichess").param("fen", START).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.opening.name").value("Start"))
                .andExpect(jsonPath("$.results.white").value(10))
                .andExpect(jsonPath("$.moves[0].san").value("e4"))
                .andExpect(jsonPath("$.moves[0].results.black").value(4))
                .andExpect(jsonPath("$.topGames[0].white.title").value("GM"))
                .andExpect(jsonPath("$.fetchedAt").value("2026-11-26T12:00:00Z"))
                .andExpect(jsonPath("$.stale").value(false))
                .andExpect(content().string(not(containsString("liu_private_token_123"))));

        assertThat(asked).hasValue("liu_private_token_123 " + START);
    }

    @Test
    void passesTheChosenSpeedsAndRatingGroups() throws Exception {
        var seen = new AtomicReference<String>();
        var explorer = new FakeExplorer() {
            @Override
            public Answer lichess(
                    String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
                seen.set(speeds + " " + ratings);
                return Answer.success(statistics());
            }
        };

        mvc(CONNECTED, explorer)
                .perform(get("/api/explorer/lichess")
                        .param("fen", START)
                        .param("speeds", "rapid,blitz")
                        .param("ratings", "1600,1800")
                        .cookie(SESSION))
                .andExpect(status().isOk());

        assertThat(seen).hasValue("[BLITZ, RAPID] [R1600, R1800]");
    }

    @Test
    void rejectsInvalidPositionsAndFiltersBeforeCheckingTheSession() throws Exception {
        var sessionChecks = new AtomicInteger();
        LichessSessionAuthorizer counting = sealed -> {
            sessionChecks.incrementAndGet();
            return CONNECTED.authorize(sealed);
        };
        MockMvc mvc = mvc(counting, new FakeExplorer());

        for (var request : List.of(
                get("/api/explorer/lichess"),
                get("/api/explorer/lichess").param("fen", "8/8/8/8/8/8/8/8 w - - 0 1"),
                get("/api/explorer/lichess").param("fen", START + "; DROP"),
                get("/api/explorer/lichess").param("fen", START).param("speeds", "rapid,rapid"),
                get("/api/explorer/lichess").param("fen", START).param("speeds", "fast"),
                get("/api/explorer/lichess").param("fen", START).param("ratings", "1500"),
                get("/api/explorer/lichess").param("fen", START).param("ratings", "1600,"))) {
            mvc.perform(request.cookie(SESSION))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_explorer_request"));
        }
        assertThat(sessionChecks).hasValue(0);
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(true);
        var explorerCalls = new AtomicInteger();
        var explorer = new FakeExplorer() {
            @Override
            public Answer lichess(
                    String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
                explorerCalls.incrementAndGet();
                return super.lichess(accessToken, position, speeds, ratings);
            }
        };
        MockMvc mvc = mvc(disconnected, explorer);

        for (String path : List.of("/api/explorer/lichess", "/api/explorer/line")) {
            mvc.perform(get(path).param("fen", START))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error").value("not_connected"))
                    .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        }
        assertThat(explorerCalls).hasValue(0);
    }

    @Test
    void mapsLichessFailuresToSafeErrors() throws Exception {
        var answer = new AtomicReference<OpeningExplorer.Answer>();
        var explorer = new FakeExplorer() {
            @Override
            public Answer lichess(
                    String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
                return answer.get();
            }
        };
        MockMvc mvc = mvc(CONNECTED, explorer);

        answer.set(OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.RATE_LIMITED, 75L));
        mvc.perform(get("/api/explorer/lichess").param("fen", START).cookie(SESSION))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "75"))
                .andExpect(jsonPath("$.error").value("lichess_rate_limited"));
        answer.set(OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAVAILABLE, null));
        mvc.perform(get("/api/explorer/lichess").param("fen", START).cookie(SESSION))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("lichess_unavailable"));
        answer.set(OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.INVALID_RESPONSE, null));
        mvc.perform(get("/api/explorer/lichess").param("fen", START).cookie(SESSION))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("invalid_lichess_response"));
        answer.set(OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAUTHORIZED, null));
        mvc.perform(get("/api/explorer/lichess").param("fen", START).cookie(SESSION))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("lichess_explorer_refused"))
                .andExpect(header().doesNotExist("Set-Cookie"));
    }

    @Test
    void playsALineAndReturnsSanAndPositions() throws Exception {
        MockMvc mvc = mvc(CONNECTED, new FakeExplorer());

        mvc.perform(get("/api/explorer/line").param("moves", "e2e4,c7c6").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.start").value(START))
                .andExpect(jsonPath("$.moves[0].san").value("e4"))
                .andExpect(jsonPath("$.moves[1].uci").value("c7c6"))
                // Every named position on the way, for the name at the position on the board.
                .andExpect(jsonPath("$.openings[0].ply").value(1))
                .andExpect(jsonPath("$.openings[0].name").value("King's Pawn Game"))
                .andExpect(jsonPath("$.openings[1].ply").value(2))
                .andExpect(jsonPath("$.openings[1].eco").value("B10"))
                .andExpect(jsonPath("$.openings[1].name").value("Caro-Kann Defense"))
                .andExpect(jsonPath("$.fen").value("rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"));
        mvc.perform(get("/api/explorer/line").param("from", START).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moves").isEmpty());
        for (String moves : List.of("e2e5", "e2e4,", ",e2e4", "e2e4;c7c6", "e2e4,".repeat(201))) {
            mvc.perform(get("/api/explorer/line").param("moves", moves).cookie(SESSION))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(get("/api/explorer/line").param("from", "bad").cookie(SESSION))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aLineNeedsNoLichessButTheLichessExplorerDoes() throws Exception {
        LichessSessionAuthorizer localOnly = new LichessSessionAuthorizer() {
            @Override
            public LichessSessionAuthorization authorize(String sealedSession) {
                return LichessSessionAuthorization.local("owner-id");
            }

            @Override
            public LichessSessionAuthorization authorizeConnected(String sealedSession) {
                return LichessSessionAuthorization.disconnected(false);
            }
        };
        MockMvc mvc = mvc(localOnly, new FakeExplorer());

        mvc.perform(get("/api/explorer/line").param("moves", "e2e4,c7c6")).andExpect(status().isOk());
        mvc.perform(get("/api/explorer/lichess").param("fen", START))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
    }

    private static MockMvc mvc(
            LichessSessionAuthorizer authorizer, OpeningExplorer explorer) {
        return MockMvcBuilders
                .standaloneSetup(new OpeningExplorerController(authorizer, explorer))
                .build();
    }

    private static OpeningExplorer.Statistics statistics() {
        return new OpeningExplorer.Statistics(
                new OpeningExplorer.Opening("A00", "Start"),
                new OpeningExplorer.Results(10, 5, 8),
                List.of(new OpeningExplorer.NextMove(
                        "e2e4", "e4", 2400, new OpeningExplorer.Results(6, 2, 4), null)),
                List.of(new OpeningExplorer.TopGame(
                        "abcdefgh",
                        "e2e4",
                        new OpeningExplorer.Player("White Player", 2700, "GM"),
                        new OpeningExplorer.Player("Black Player", 2650, null),
                        "white",
                        2020)),
                Instant.parse("2026-11-26T12:00:00Z"),
                false);
    }

    private static class FakeExplorer implements OpeningExplorer {

        @Override
        public Answer masters(ExplorerPosition position) {
            throw new AssertionError("Only the Lichess database is asked");
        }

        @Override
        public Answer lichess(
                String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
            return Answer.success(statistics());
        }
    }
}
