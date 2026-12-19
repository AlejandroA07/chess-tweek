package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.gamereview.PositionAnalysis;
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

class PlaythroughControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final Instant FETCHED = Instant.parse("2026-12-01T10:00:00Z");
    private static final String AFTER_BF4 = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";
    private static final String AFTER_C5 = "rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3";
    private static final String AFTER_E3 = "rnbqkbnr/pp2pppp/8/2pp4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3";
    private static final String AFTER_NF6 = "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3";
    private static final String BEFORE_MATE = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";
    private static final String MATED = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";

    /** The Game Review's finding for 2... c5, as the coach card reads it. */
    private static final GameReviews.JudgedMove REVIEW = new GameReviews.JudgedMove(
            4, "c5", "c7c5", AFTER_BF4, "opening", "quick", "mistake", "none", false, "g8f6", "Nf6",
            1000, 600, 400, "none", List.of(), List.of(),
            List.of(new GameReviews.Tactic("hanging_piece", "allowed", "pawn", "c5", List.of())), null, null);

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private final Map<String, List<OpeningExplorer.NextMove>> mastersMoves = new HashMap<>(Map.of(
            AFTER_C5, List.of(
                    new OpeningExplorer.NextMove("e2e3", "e3", 2500, new OpeningExplorer.Results(20, 15, 5), null),
                    new OpeningExplorer.NextMove("c2c3", "c3", 2500, new OpeningExplorer.Results(10, 5, 5), null)),
            AFTER_BF4, List.of(
                    new OpeningExplorer.NextMove("g8f6", "Nf6", 2500, new OpeningExplorer.Results(100, 100, 100), null))));
    private OpeningExplorer.Answer mastersFailure;
    private MoveJudge.Result judged = new MoveJudge.Result(MoveJudge.Status.READY, new MoveJudge.Judgement(
            false, MoveJudge.Label.MISTAKE, MoveJudge.MateEvent.NONE, 20.04, 1000, 1400,
            new MoveJudge.Score(-30, null), List.of("g8f6", "e2e3"),
            new MoveJudge.Score(80, null), List.of("d4c5", "e7e6"),
            MoveJudge.Ending.NONE, REVIEW));
    private PositionAnalysis.Result engineLine =
            new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("g8f6", "e2e3"), -25, null, 1100);

    @Test
    void judgesTheMoveAndRepliesWithTheMastersMainMoveInTheory() throws Exception {
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.move.san").value("c5"))
                .andExpect(jsonPath("$.move.fen").value(AFTER_C5))
                .andExpect(jsonPath("$.judgement.playedBest").value(false))
                .andExpect(jsonPath("$.judgement.label").value("mistake"))
                .andExpect(jsonPath("$.judgement.mateEvent").value("none"))
                .andExpect(jsonPath("$.judgement.lossPercentagePoints").value(20.0))
                .andExpect(jsonPath("$.judgement.whiteExpectedBefore").value(1000))
                .andExpect(jsonPath("$.judgement.whiteExpectedAfter").value(1400))
                .andExpect(jsonPath("$.judgement.scoreBefore.centipawns").value(-30))
                .andExpect(jsonPath("$.judgement.bestLine[0].san").value("Nf6"))
                .andExpect(jsonPath("$.judgement.bestLine[1].san").value("e3"))
                .andExpect(jsonPath("$.judgement.scoreAfter.centipawns").value(80))
                .andExpect(jsonPath("$.judgement.answerLine[0].san").value("dxc5"))
                .andExpect(jsonPath("$.judgement.ending").value("none"))
                .andExpect(jsonPath("$.judgement.review.ply").value(4))
                .andExpect(jsonPath("$.judgement.review.bestMoveSan").value("Nf6"))
                .andExpect(jsonPath("$.judgement.review.tactics[0].theme").value("hanging_piece"))
                .andExpect(jsonPath("$.reply.san").value("e3"))
                .andExpect(jsonPath("$.reply.source").value("masters"))
                .andExpect(jsonPath("$.reply.games").value(40))
                .andExpect(jsonPath("$.reply.ending").value("none"))
                // A Masters reply is searched once more, so the evaluation bar follows it.
                .andExpect(jsonPath("$.reply.evaluation.whiteExpected").value(1100))
                .andExpect(jsonPath("$.reply.evaluation.centipawns").value(-25))
                .andExpect(jsonPath("$.theory").value(true))
                .andExpect(jsonPath("$.lichessFailed").value(false))
                .andExpect(content().string(not(containsString("liu_token"))));

        assertThat(calls).containsExactly(
                "judge QUICK c7c5 " + AFTER_BF4, "masters " + AFTER_C5, "engine QUICK " + AFTER_E3);
    }

    @Test
    void passesTheOpponentsPreviousMoveToTheTacticRules() throws Exception {
        String afterD5 = "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2";
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\",\"previous\":{\"fen\":\""
                        + afterD5 + "\",\"move\":\"c1f4\"}}"))
                .andExpect(status().isOk());
        assertThat(calls.getFirst()).isEqualTo("judge QUICK c7c5 " + AFTER_BF4 + " after c1f4 from " + afterD5);

        // A previous move that does not reach the position is refused before the session.
        calls.clear();
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\",\"previous\":{\"fen\":\""
                        + afterD5 + "\",\"move\":\"g1f3\"}}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_playthrough_request"));
        assertThat(calls).isEmpty();
    }

    @Test
    void aMastersReplyKeepsNoEvaluationWhenTheSearchCannotRun() throws Exception {
        engineLine = PositionAnalysis.Result.failed(PositionAnalysis.Status.ENGINE_BUSY);
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.source").value("masters"))
                .andExpect(jsonPath("$.reply.evaluation").isEmpty());
    }

    @Test
    void repliesWithStockfishOnceTheLineLeavesTheory() throws Exception {
        // Each Masters move was played once only: that is no longer theory.
        mastersMoves.put(AFTER_C5, List.of(
                new OpeningExplorer.NextMove("e2e3", "e3", 2500, new OpeningExplorer.Results(1, 0, 0), null)));
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\",\"depth\":\"deep\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.san").value("dxc5"))
                .andExpect(jsonPath("$.reply.source").value("stockfish"))
                .andExpect(jsonPath("$.reply.games").isEmpty())
                // Stockfish's reply keeps the score of the line it starts.
                .andExpect(jsonPath("$.reply.evaluation.whiteExpected").value(1400))
                .andExpect(jsonPath("$.reply.evaluation.centipawns").value(80))
                .andExpect(jsonPath("$.theory").value(false))
                .andExpect(jsonPath("$.lichessFailed").value(false));
        assertThat(calls).containsExactly("judge DEEP c7c5 " + AFTER_BF4, "masters " + AFTER_C5);

        // Outside theory, Lichess is not asked again.
        calls.clear();
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\",\"theory\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.source").value("stockfish"))
                .andExpect(jsonPath("$.theory").value(false));
        assertThat(calls).containsExactly("judge QUICK c7c5 " + AFTER_BF4);
    }

    @Test
    void stockfishRepliesInsideTheoryWhenLichessFails() throws Exception {
        mastersFailure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.RATE_LIMITED, 60L);
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.source").value("stockfish"))
                .andExpect(jsonPath("$.theory").value(true))
                .andExpect(jsonPath("$.lichessFailed").value(true));
    }

    @Test
    void aMoveThatEndsTheGameHasNoReply() throws Exception {
        judged = new MoveJudge.Result(MoveJudge.Status.READY, new MoveJudge.Judgement(
                true, MoveJudge.Label.NONE, MoveJudge.MateEvent.NONE, 0, 0, 0,
                new MoveJudge.Score(null, -1), List.of("d8h4"), null, List.of(), MoveJudge.Ending.CHECKMATE, REVIEW));
        String beforeMate = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";

        mvc(connected()).perform(move("{\"fen\":\"" + beforeMate + "\",\"move\":\"d8h4\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.move.san").value("Qh4#"))
                .andExpect(jsonPath("$.judgement.ending").value("checkmate"))
                .andExpect(jsonPath("$.judgement.scoreBefore.mate").value(-1))
                .andExpect(jsonPath("$.judgement.scoreAfter").isEmpty())
                .andExpect(jsonPath("$.judgement.answerLine").isEmpty())
                .andExpect(jsonPath("$.reply").isEmpty());
        assertThat(calls).containsExactly("judge QUICK d8h4 " + beforeMate);
    }

    @Test
    void namesEachEngineProblemAndRejectsAnIllegalEngineLine() throws Exception {
        String[][] cases = {
            {"NO_PROFILE", "409", "engine_profile_missing"},
            {"PROFILE_OUTDATED", "409", "engine_profile_outdated"},
            {"ENGINE_BUSY", "503", "engine_busy"},
            {"ENGINE_UNAVAILABLE", "503", "engine_unavailable"},
            {"FAILED", "503", "engine_failed"},
        };
        for (String[] item : cases) {
            judged = MoveJudge.Result.failed(MoveJudge.Status.valueOf(item[0]));
            mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                    .andExpect(status().is(Integer.parseInt(item[1])))
                    .andExpect(jsonPath("$.error").value(item[2]));
            engineLine = PositionAnalysis.Result.failed(PositionAnalysis.Status.valueOf(item[0]));
            mvc(connected()).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\",\"theory\":false}"))
                    .andExpect(status().is(Integer.parseInt(item[1])))
                    .andExpect(jsonPath("$.error").value(item[2]));
        }
        judged = new MoveJudge.Result(MoveJudge.Status.READY, new MoveJudge.Judgement(
                false, MoveJudge.Label.NONE, MoveJudge.MateEvent.NONE, 1, 1000, 1000,
                new MoveJudge.Score(0, null), List.of("a1a8"), new MoveJudge.Score(0, null), List.of("d4c5"),
                MoveJudge.Ending.NONE, REVIEW));
        mvc(connected()).perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("engine_failed"));
        assertThat(calls).noneMatch(call -> call.startsWith("masters"));
    }

    @Test
    void repliesForTheOtherSideAtTheStart() throws Exception {
        mvc(connected()).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.san").value("Nf6"))
                .andExpect(jsonPath("$.reply.source").value("masters"))
                .andExpect(jsonPath("$.reply.games").value(300))
                .andExpect(jsonPath("$.reply.evaluation.whiteExpected").value(1100))
                .andExpect(jsonPath("$.theory").value(true));
        assertThat(calls).containsExactly("masters " + AFTER_BF4, "engine QUICK " + AFTER_NF6);

        calls.clear();
        mvc(connected()).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\",\"depth\":\"deep\",\"theory\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.san").value("Nf6"))
                .andExpect(jsonPath("$.reply.source").value("stockfish"))
                .andExpect(jsonPath("$.reply.evaluation.whiteExpected").value(1100))
                .andExpect(jsonPath("$.theory").value(false))
                .andExpect(jsonPath("$.lichessFailed").value(false));
        assertThat(calls).containsExactly("engine DEEP " + AFTER_BF4);

        calls.clear();
        mastersFailure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAVAILABLE, null);
        mvc(connected()).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.source").value("stockfish"))
                .andExpect(jsonPath("$.theory").value(true))
                .andExpect(jsonPath("$.lichessFailed").value(true));
        assertThat(calls).containsExactly("masters " + AFTER_BF4, "engine QUICK " + AFTER_BF4);
    }

    @Test
    void saysWhenTheReplyEndsTheGame() throws Exception {
        engineLine = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("d8h4"), null, -1, 0);
        mvc(connected()).perform(reply("{\"fen\":\"" + BEFORE_MATE + "\",\"theory\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.san").value("Qh4#"))
                .andExpect(jsonPath("$.reply.ending").value("checkmate"))
                // White is mated: White's expected score is a loss, with no engine score.
                .andExpect(jsonPath("$.reply.evaluation.whiteExpected").value(0))
                .andExpect(jsonPath("$.reply.evaluation.mate").isEmpty());
    }

    @Test
    void acceptsOnlySameOriginPostsAndValidatesBeforeTheSession() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(post("/api/study/playthrough/move").cookie(SESSION).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/study/playthrough/reply").cookie(SESSION).header("Origin", "https://example.com")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/study/playthrough/move").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isMethodNotAllowed());

        String[] invalidMoves = {
            "{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"e2e4\"}",
            "{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5; drop\"}",
            "{\"fen\":\"" + AFTER_BF4 + "\"}",
            "{\"fen\":\"not a fen\",\"move\":\"c7c5\"}",
            "{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\",\"depth\":\"forever\"}",
            "{}",
        };
        for (String body : invalidMoves) {
            mvc.perform(move(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_playthrough_request"));
        }
        String[] invalidReplies = {
            "{\"fen\":\"" + MATED + "\"}",
            "{\"fen\":\"8/8/8/8/8/8/8/8 w - - 0 1\"}",
            "{\"fen\":\"" + AFTER_BF4 + "\",\"depth\":\"\"}",
            "{}",
        };
        for (String body : invalidReplies) {
            mvc.perform(reply(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_playthrough_request"));
        }

        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();
    }

    @Test
    void repliesWithTheMastersMainMoveWithTheLocalProfileAlone() throws Exception {
        // The Masters explorer answers without a login, so Lichess is not needed (owner decision 19).
        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isOk());
        assertThat(calls).first().isEqualTo("masters " + AFTER_BF4);
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        mvc(sealed -> LichessSessionAuthorization.disconnected(true))
                .perform(move("{\"fen\":\"" + AFTER_BF4 + "\",\"move\":\"c7c5\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"))
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        mvc(sealed -> LichessSessionAuthorization.unavailable()).perform(reply("{\"fen\":\"" + AFTER_BF4 + "\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));
        assertThat(calls).isEmpty();
    }

    private static MockHttpServletRequestBuilder move(String body) {
        return post("/api/study/playthrough/move").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static MockHttpServletRequestBuilder reply(String body) {
        return post("/api/study/playthrough/reply").cookie(SESSION).header("Origin", ORIGIN)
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
                return Answer.success(new Statistics(null, new Results(300, 0, 0),
                        mastersMoves.getOrDefault(position.fen(), List.of()), List.of(), FETCHED, false));
            }

            @Override
            public Answer lichess(String accessToken, ExplorerPosition position, Set<Speed> speeds,
                    Set<RatingGroup> ratings) {
                throw new AssertionError("Only Masters is asked");
            }

            @Override
            public GameAnswer mastersGame(String gameId) {
                throw new AssertionError("No Masters game is downloaded");
            }
        };
        MoveJudge judge = (before, uci, depth, previous) -> {
            calls.add("judge " + depth + " " + uci + " " + before.fen()
                    + (previous == null ? "" : " after " + previous.uci() + " from " + previous.before().fen()));
            return judged;
        };
        PositionAnalysis engine = (position, depth) -> {
            calls.add("engine " + depth + " " + position.fen());
            return engineLine;
        };
        return MockMvcBuilders.standaloneSetup(new PlaythroughController(authorizer, explorer, judge, engine)).build();
    }
}
