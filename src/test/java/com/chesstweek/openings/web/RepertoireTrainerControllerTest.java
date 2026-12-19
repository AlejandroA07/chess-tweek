package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.gamereview.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.RepertoireTrainer;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.infrastructure.TrainerEngine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RepertoireTrainerControllerTest {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");

    @Test
    void startsAnswersAndReadsASessionWithTheTokenOnTheServerOnly() throws Exception {
        var trainer = new FakeTrainer();
        MockMvc mvc = mvc(CONNECTED, trainer);

        mvc.perform(post("/api/repertoires/7/training").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sessionId").value(3))
                .andExpect(jsonPath("$.stage").value("your_move"))
                .andExpect(jsonPath("$.color").value("white"))
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("liu_token"))));
        mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"e2e4\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("replay"))
                .andExpect(jsonPath("$.feedback.right").value(false))
                .andExpect(jsonPath("$.feedback.expected.san").value("d4"))
                .andExpect(jsonPath("$.feedback.playedScore.centipawns").value(-20))
                .andExpect(jsonPath("$.feedback.betterMove").doesNotExist());
        mvc.perform(post("/api/repertoire-training/3/proceed").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.problem").value("engine_busy"));
        mvc.perform(get("/api/repertoire-training/3").cookie(SESSION)).andExpect(status().isOk());
        mvc.perform(get("/api/repertoire-training/3/summary").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rightFirst").value(4))
                .andExpect(jsonPath("$.weakest[0].wrong").value(2));
        mvc.perform(post("/api/repertoire-training/3/better-move").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"c2c4\"}"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/repertoire-training/3/stop").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());

        assertThat(trainer.calls).containsExactly(
                "start owner-id 7 liu_token",
                "answer owner-id 3 e2e4 liu_token",
                "proceed owner-id 3 liu_token",
                "current owner-id 3",
                "summary owner-id 3",
                "better owner-id 3 c2c4",
                "stop owner-id 3");
    }

    @Test
    void refusesOtherOriginsBadInputAndNamesEachRefusal() throws Exception {
        var trainer = new FakeTrainer();
        MockMvc mvc = mvc(CONNECTED, trainer);

        mvc.perform(post("/api/repertoires/7/training").cookie(SESSION).header("Origin", "https://evil.example"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION))
                .andExpect(status().isForbidden());
        for (String body : List.of("{\"uci\":\"castle\"}", "{}", "{\"uci\":\"e2e9\"}")) {
            mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/repertoires/0/training").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/repertoire-training/abc").cookie(SESSION)).andExpect(status().isBadRequest());
        assertThat(trainer.calls).isEmpty();

        mvc.perform(get("/api/repertoire-training/9").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("repertoire_session_not_found"));
        trainer.refusal = RepertoireTrainer.TrainerException.Reason.WRONG_STAGE;
        mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"d2d4\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("repertoire_session_stale"));
        trainer.refusal = RepertoireTrainer.TrainerException.Reason.FINISHED;
        mvc.perform(post("/api/repertoire-training/3/proceed").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("repertoire_session_finished"));
        trainer.refusal = RepertoireTrainer.TrainerException.Reason.NO_BETTER_MOVE;
        mvc.perform(post("/api/repertoire-training/3/better-move").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"c2c4\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("no_better_move"));
        trainer.refusal = RepertoireTrainer.TrainerException.Reason.ILLEGAL_MOVE;
        mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"d2d5\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("illegal_training_move"));
    }

    @Test
    void trainsWithTheLocalProfileAloneAndNoToken() throws Exception {
        // Owner decision 21: without Lichess the trainer runs on the stored lines.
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
        var trainer = new FakeTrainer();
        MockMvc mvc = mvc(localOnly, trainer);

        mvc.perform(post("/api/repertoires/7/training").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated());
        mvc.perform(post("/api/repertoire-training/3/answer").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"e2e4\"}"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/repertoire-training/3/proceed").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());

        assertThat(trainer.calls).containsExactly(
                "start owner-id 7 null",
                "answer owner-id 3 e2e4 null",
                "proceed owner-id 3 null");
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(false);
        var trainer = new FakeTrainer();
        MockMvc mvc = mvc(disconnected, trainer);

        mvc.perform(post("/api/repertoires/7/training").header("Origin", ORIGIN)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/repertoire-training/3")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/repertoire-training/3/summary")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/repertoire-training/3/answer").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"uci\":\"d2d4\"}"))
                .andExpect(status().isUnauthorized());
        assertThat(trainer.calls).isEmpty();
    }

    private static MockMvc mvc(LichessSessionAuthorizer authorizer, RepertoireTrainer trainer) {
        PositionAnalysis analysis = (position, depth) -> PositionAnalysis.Result.failed(PositionAnalysis.Status.ENGINE_BUSY);
        return MockMvcBuilders.standaloneSetup(new RepertoireTrainerController(authorizer, trainer, new TrainerEngine(analysis)))
                .build();
    }

    private static final class FakeTrainer implements RepertoireTrainer {

        private final List<String> calls = new ArrayList<>();
        private TrainerException.Reason refusal;

        private void refuse() {
            if (refusal != null) {
                throw new TrainerException(refusal);
            }
        }

        private static Drill drill(long id, Stage stage, Feedback feedback, Problem problem) {
            return new Drill(id, 7, "London System", Repertoires.Color.WHITE, stage, START, List.of(), START, true, 1, 20,
                    feedback, problem, null, null);
        }

        @Override
        public Drill start(String accountId, long repertoireId, String accessToken, Engine engine) {
            refuse();
            calls.add("start " + accountId + " " + repertoireId + " " + accessToken);
            return drill(3, Stage.YOUR_MOVE, null, null);
        }

        @Override
        public Optional<Drill> current(String accountId, long sessionId) {
            if (sessionId != 3) {
                return Optional.empty();
            }
            calls.add("current " + accountId + " " + sessionId);
            return Optional.of(drill(3, Stage.YOUR_MOVE, null, null));
        }

        @Override
        public Drill proceed(String accountId, long sessionId, String accessToken, Engine engine) {
            refuse();
            calls.add("proceed " + accountId + " " + sessionId + " " + accessToken);
            // The engine really is reached: the stub analysis answers that it is busy.
            Search search = engine.best(com.chesstweek.shared.chess.ExplorerPosition.parse(START).orElseThrow(), true);
            return drill(3, Stage.PENDING, null,
                    search.status() == EngineStatus.ENGINE_BUSY ? Problem.ENGINE_BUSY : Problem.ENGINE_FAILED);
        }

        @Override
        public Drill answer(String accountId, long sessionId, String uci, String accessToken, Engine engine) {
            refuse();
            calls.add("answer " + accountId + " " + sessionId + " " + uci + " " + accessToken);
            return drill(3, Stage.REPLAY, new Feedback(false, new PlayedMove("e2e4", "e4"), new PlayedMove("d2d4", "d4"),
                    new Score(-20, null), new Score(25, null), "Plan", null, null, null), null);
        }

        @Override
        public Drill acceptBetterMove(String accountId, long sessionId, String uci) {
            refuse();
            calls.add("better " + accountId + " " + sessionId + " " + uci);
            return drill(3, Stage.REPLAY, null, null);
        }

        @Override
        public Drill stop(String accountId, long sessionId) {
            refuse();
            calls.add("stop " + accountId + " " + sessionId);
            return drill(3, Stage.FINISHED, null, null);
        }

        @Override
        public Optional<Summary> summary(String accountId, long sessionId) {
            calls.add("summary " + accountId + " " + sessionId);
            return Optional.of(new Summary(3, 7, false, 5, 4, 2, 1, 6,
                    List.of(new WeakPosition(START, List.of(), 2, 1))));
        }
    }
}
