package com.chesstweek.composition.web;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.training.ThinkingPractice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ThinkingPracticeControllerTest {

    private static final String BASE = "/api/training/thinking-practice";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION =
            new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String FULL_BODY = """
            {"answers":{"read":{"text":"The rook attacks my queen."},
                        "choose":{"text":"Qf4"},
                        "test":{"notSure":true},
                        "verify":{"text":"f4 is safe."}},
             "move":"f2f4"}
            """;

    @Test
    void servesTheCatalogAnonymouslyWithoutWithheldReferences() throws Exception {
        var authorizations = new AtomicInteger();
        mockMvc(sealed -> {
                    authorizations.incrementAndGet();
                    return connected();
                }, new FakePractice())
                .perform(get(BASE))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.routine[0].key").value("read"))
                .andExpect(jsonPath("$.positions[0].stage").value("worked_example"))
                .andExpect(jsonPath("$.positions[0].workedReference.acceptedMoves[0]")
                        .value("e2e4"))
                .andExpect(jsonPath("$.positions[1].stage").value("full_routine"))
                .andExpect(jsonPath("$.positions[1].workedReference").isEmpty())
                .andExpect(content().string(not(containsString("SECRET"))))
                .andExpect(content().string(not(containsString("g1f3"))))
                .andExpect(content().string(not(containsString("Nf3"))));
        assertThat(authorizations).hasValue(0);
    }

    @Test
    void startsAndCommitsForTheAuthorizedAccountOnly() throws Exception {
        FakePractice practice = new FakePractice();
        MockMvc mockMvc = mockMvc(sealed -> connected(), practice);

        mockMvc.perform(post(BASE + "/positions/full/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"helpLevel\":\"cues\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.attemptId").value(7));
        assertThat(practice.helpLevel).hasValue(ThinkingPractice.HelpLevel.CUES);

        mockMvc.perform(post(BASE + "/attempts/7/response")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(FULL_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moveResult").value("checked_answer"))
                .andExpect(jsonPath("$.kind").value("independent"))
                .andExpect(jsonPath("$.reference.referenceLine[1]").value("g1f3"))
                .andExpect(jsonPath("$.reference.referenceLineSan[1]").value("Nf3"))
                .andExpect(jsonPath("$.moveSan").value("f4"))
                .andExpect(jsonPath("$.reference.steps.read").value("SECRET read"));
        ThinkingPractice.Response response = practice.response.get();
        assertThat(response.move()).isEqualTo("f2f4");
        assertThat(response.answers().get(ThinkingPractice.Step.TEST).notSure()).isTrue();
        assertThat(practice.account).hasValue("owner-id");

        mockMvc.perform(post(BASE + "/attempts/7/self-assessment")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assessments\":{\"read\":\"matched\"}}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(get(BASE + "/progress").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.positions.full.committed").value(1))
                .andExpect(jsonPath("$.positions.full.lastKind").value("independent"));
    }

    @Test
    void refusesCrossOriginDisconnectedAndMalformedRequests() throws Exception {
        FakePractice practice = new FakePractice();
        MockMvc mockMvc = mockMvc(sealed -> connected(), practice);

        mockMvc.perform(post(BASE + "/attempts/7/response")
                        .cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON).content(FULL_BODY))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(BASE + "/attempts/7/response")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON).content(FULL_BODY))
                .andExpect(status().isForbidden());
        for (String body : List.of(
                "{}",
                "{\"answers\":{\"guess\":{\"text\":\"x\"}},\"move\":\"f2f4\"}",
                "{\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f2f9\"}",
                "{\"answers\":{\"read\":{\"text\":\"x\"}}}",
                "{\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f2f4\",\"moveNotSure\":true}",
                "{\"answers\":{\"READ\":{\"text\":\"x\"}},\"move\":\"f2f4\"}")) {
            mockMvc.perform(post(BASE + "/attempts/7/response")
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        mockMvc.perform(post(BASE + "/positions/Bad_Key/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"helpLevel\":\"cues\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post(BASE + "/positions/full/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"helpLevel\":\"all\"}"))
                .andExpect(status().isBadRequest());
        assertThat(practice.calls).hasValue(0);

        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(false),
                practice);
        disconnected.perform(get(BASE + "/progress"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        disconnected.perform(post(BASE + "/attempts/7/response")
                        .header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(FULL_BODY))
                .andExpect(status().isUnauthorized());
        assertThat(practice.calls).hasValue(0);
    }

    @Test
    void mapsDeniedOutcomesToSafeErrors() throws Exception {
        FakePractice practice = new FakePractice();
        MockMvc mockMvc = mockMvc(sealed -> connected(), practice);
        Map<ThinkingPractice.CommitOutcome, Integer> statuses = Map.of(
                ThinkingPractice.CommitOutcome.NOT_FOUND, 404,
                ThinkingPractice.CommitOutcome.FINISHED, 409,
                ThinkingPractice.CommitOutcome.ILLEGAL_MOVE, 400,
                ThinkingPractice.CommitOutcome.INVALID, 400);
        for (var entry : statuses.entrySet()) {
            practice.commitOutcome = entry.getKey();
            mockMvc.perform(post(BASE + "/attempts/7/response")
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(FULL_BODY))
                    .andExpect(status().is(entry.getValue()))
                    .andExpect(content().string(not(containsString("SECRET"))));
        }
        practice.referenceOutcome = ThinkingPractice.ReferenceOutcome.WITHHELD;
        mockMvc.perform(get(BASE + "/positions/full/reference").cookie(SESSION))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("practice_reference_withheld"))
                .andExpect(content().string(not(containsString("SECRET"))));
        practice.startOutcome = ThinkingPractice.StartOutcome.WORKED_EXAMPLE;
        mockMvc.perform(post(BASE + "/positions/example/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"helpLevel\":\"full\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("practice_wrong_stage"));
        practice.failure = true;
        mockMvc.perform(get(BASE + "/progress").cookie(SESSION))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("training_unavailable"));
    }

    private static MockMvc mockMvc(LichessSessionAuthorizer authorizer, ThinkingPractice practice) {
        return MockMvcBuilders.standaloneSetup(new ThinkingPracticeController(authorizer, practice))
                .build();
    }

    private static LichessSessionAuthorization connected() {
        return LichessSessionAuthorization.connected(
                "owner-id", "ChessOwner", "liu_private_token_123");
    }

    private static final class FakePractice implements ThinkingPractice {

        private static final Reference REFERENCE = new Reference(
                List.of("e2e4"),
                List.of("e4"),
                List.of("e2e4", "g1f3"),
                List.of("e4", "Nf3"),
                Map.of(Step.READ, "SECRET read", Step.CHOOSE, "SECRET choose",
                        Step.TEST, "SECRET test", Step.VERIFY, "SECRET verify"),
                "SECRET summary");
        private static final Reference EXAMPLE = new Reference(
                List.of("e2e4"), List.of("e4"), List.of("e2e4"), List.of("e4"),
                Map.of(Step.READ, "Shown."), "Shown.");

        final AtomicInteger calls = new AtomicInteger();
        final AtomicReference<String> account = new AtomicReference<>();
        final AtomicReference<HelpLevel> helpLevel = new AtomicReference<>();
        final AtomicReference<Response> response = new AtomicReference<>();
        CommitOutcome commitOutcome = CommitOutcome.COMMITTED;
        ReferenceOutcome referenceOutcome = ReferenceOutcome.SHOWN;
        StartOutcome startOutcome = StartOutcome.STARTED;
        boolean failure;

        @Override
        public Catalog catalog() {
            Source source = new Source("lichess-game", "abcdEFGH", null, 3);
            String fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
            return new Catalog("thinking-practice", 1, "Thinking Practice", "CC0.",
                    List.of(new RoutineStep(Step.READ, "Read", "Cue", List.of("Q?"))),
                    List.of(new Theme("threat", "Threat", "Text.")),
                    List.of(
                            new Position("example", "threat", Stage.WORKED_EXAMPLE, source,
                                    fen, "e2e4", "e4", fen, Orientation.WHITE,
                                    EXAMPLE.steps(), EXAMPLE),
                            new Position("full", "threat", Stage.FULL_ROUTINE, source,
                                    fen, "e2e4", "e4", fen, Orientation.WHITE, Map.of(), null)));
        }

        @Override
        public Progress progress(String accountId) {
            touch(accountId);
            return new Progress(1, Map.of("full", new PositionProgress(
                    0, 1, 1, MoveResult.CHECKED_ANSWER, ExerciseKind.INDEPENDENT)));
        }

        @Override
        public ExampleOutcome viewExample(String accountId, String positionKey) {
            touch(accountId);
            return ExampleOutcome.RECORDED;
        }

        @Override
        public StartResult start(String accountId, String positionKey, HelpLevel level) {
            touch(accountId);
            helpLevel.set(level);
            return new StartResult(startOutcome, startOutcome == StartOutcome.STARTED ? 7 : 0);
        }

        @Override
        public CommitResult commit(String accountId, long attemptId, Response value) {
            touch(accountId);
            response.set(value);
            return commitOutcome == CommitOutcome.COMMITTED
                    ? new CommitResult(commitOutcome, new Committed(
                            attemptId, "full", "f2f4", "f4", MoveResult.CHECKED_ANSWER,
                            ExerciseKind.INDEPENDENT, false, REFERENCE))
                    : new CommitResult(commitOutcome, null);
        }

        @Override
        public ReferenceResult reference(String accountId, String positionKey) {
            touch(accountId);
            return new ReferenceResult(
                    referenceOutcome, referenceOutcome == ReferenceOutcome.SHOWN ? REFERENCE : null);
        }

        @Override
        public AssessmentOutcome assess(
                String accountId, long attemptId, Map<Step, SelfAssessment> assessments) {
            touch(accountId);
            return AssessmentOutcome.SAVED;
        }

        private void touch(String accountId) {
            if (failure) {
                throw new IllegalStateException("storage failed");
            }
            calls.incrementAndGet();
            account.set(accountId);
        }
    }
}
