package com.chesstweek.composition.web;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.training.PuzzleLoop;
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

class PuzzleLoopControllerTest {

    private static final String BASE = "/api/training/puzzle-loop";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION =
            new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String COMMIT_BODY = """
            {"helpLevel":"cues",
             "answers":{"read":{"text":"The knight attacks f2."},
                        "choose":{"text":"Ng5"},
                        "test":{"notSure":true},
                        "verify":{"text":"g5 is defended."}},
             "move":"f3g5"}
            """;

    @Test
    void servesTheOverviewAndTheOpenExerciseForTheAuthorizedAccount() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);

        mockMvc.perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.ownPuzzlePositions").value(3))
                .andExpect(jsonPath("$.ordinaryPositions").value(5))
                .andExpect(jsonPath("$.libraryAvailable").value(true))
                .andExpect(jsonPath("$.defaultRange.min").value(1400))
                .andExpect(jsonPath("$.defaultRange.max").value(1799))
                .andExpect(jsonPath("$.ratingLimits.minSpan").value(99))
                .andExpect(jsonPath("$.counts.finishedExercises").value(2));
        assertThat(loop.account).hasValue("owner-id");

        mockMvc.perform(get(BASE + "/current").cookie(SESSION))
                .andExpect(status().isNoContent());
        loop.current = Optional.of(exercise());
        mockMvc.perform(get(BASE + "/current").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exerciseId").value(9))
                .andExpect(jsonPath("$.orientation").value("white"))
                .andExpect(content().string(not(containsString("SECRET"))));
    }

    @Test
    void startsAnExerciseWithoutRevealingItsSourceOrAnswer() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);

        mockMvc.perform(post(BASE + "/exercises")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"minRating\":1500,\"maxRating\":1899}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.exerciseId").value(9))
                .andExpect(jsonPath("$.decisionIndex").value(0))
                .andExpect(jsonPath("$.lastMoveSan").value("Nf6"))
                .andExpect(jsonPath("$.kind").value("independent"))
                .andExpect(jsonPath("$.range.max").value(1899))
                .andExpect(jsonPath("$.source").doesNotExist())
                .andExpect(content().string(not(containsString("library"))))
                .andExpect(content().string(not(containsString("SECRET"))));
        assertThat(loop.range).hasValue(new PuzzleLoop.RatingRange(1500, 1899));

        loop.nextOutcome = PuzzleLoop.NextOutcome.NO_POSITION;
        mockMvc.perform(post(BASE + "/exercises")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"minRating\":1500,\"maxRating\":1899}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("loop_no_position"));

        loop.nextOutcome = PuzzleLoop.NextOutcome.STARTED;
        mockMvc.perform(post(BASE + "/exercises/9/try-again")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.exerciseId").value(9));
        loop.nextOutcome = PuzzleLoop.NextOutcome.NOT_FOUND;
        mockMvc.perform(post(BASE + "/exercises/9/try-again")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("attempt_not_found"));
    }

    @Test
    void commitsADecisionAndRevealsTheSourceOnlyWithTheLastFeedback() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);

        mockMvc.perform(post(BASE + "/exercises/9/decisions/0")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moveResult").value("checked_answer"))
                .andExpect(jsonPath("$.acceptedMovesSan[0]").value("Ng5"))
                .andExpect(jsonPath("$.next.decisionIndex").value(1))
                .andExpect(jsonPath("$.source").isEmpty());
        assertThat(loop.helpLevel).hasValue(ThinkingPractice.HelpLevel.CUES);
        ThinkingPractice.Response response = loop.response.get();
        assertThat(response.move()).isEqualTo("f3g5");
        assertThat(response.answers().get(ThinkingPractice.Step.TEST).notSure()).isTrue();
        assertThat(response.answers().get(ThinkingPractice.Step.READ).text())
                .isEqualTo("The knight attacks f2.");

        loop.last = true;
        mockMvc.perform(post(BASE + "/exercises/9/decisions/1")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.next").isEmpty())
                .andExpect(jsonPath("$.source.kind").value("library"))
                .andExpect(jsonPath("$.source.puzzleId").value("Ab12C"))
                .andExpect(jsonPath("$.source.themes[0]").value("fork"));
        assertThat(loop.decision).hasValue(1);
    }

    @Test
    void refusesCrossOriginDisconnectedAndMalformedRequests() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);

        mockMvc.perform(post(BASE + "/exercises/9/decisions/0")
                        .cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(BASE + "/exercises")
                        .cookie(SESSION).header("Origin", ORIGIN)
                        .header("Sec-Fetch-Site", "cross-site")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"minRating\":1400,\"maxRating\":1799}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(BASE + "/exercises/9/try-again")
                        .cookie(SESSION).header("Origin", "https://evil.example"))
                .andExpect(status().isForbidden());
        for (String range : List.of(
                "{}",
                "{\"minRating\":1400}",
                "{\"minRating\":1800,\"maxRating\":1400}",
                "{\"minRating\":1500,\"maxRating\":1550}",
                "{\"minRating\":100,\"maxRating\":1400}",
                "{\"minRating\":1400,\"maxRating\":9000}")) {
            mockMvc.perform(post(BASE + "/exercises")
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(range))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        for (String body : List.of(
                "{}",
                "{\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f3g5\"}",
                "{\"helpLevel\":\"all\",\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f3g5\"}",
                "{\"helpLevel\":\"full\",\"answers\":{\"guess\":{\"text\":\"x\"}},\"move\":\"f3g5\"}",
                "{\"helpLevel\":\"full\",\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f3g9\"}",
                "{\"helpLevel\":\"full\",\"answers\":{\"read\":{\"text\":\"x\"}}}",
                "{\"helpLevel\":\"full\",\"answers\":{\"read\":{\"text\":\"x\"}},\"move\":\"f3g5\",\"moveNotSure\":true}")) {
            mockMvc.perform(post(BASE + "/exercises/9/decisions/0")
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        for (String path : List.of("/exercises/0/decisions/0", "/exercises/9/decisions/-1",
                "/exercises/9/decisions/64")) {
            mockMvc.perform(post(BASE + path)
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                    .andExpect(status().isBadRequest());
        }
        assertThat(loop.calls).hasValue(0);

        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(false), loop);
        disconnected.perform(get(BASE))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        disconnected.perform(get(BASE + "/current"))
                .andExpect(status().isUnauthorized());
        disconnected.perform(post(BASE + "/exercises/9/decisions/0")
                        .header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                .andExpect(status().isUnauthorized());
        assertThat(loop.calls).hasValue(0);
    }

    @Test
    void savesTheOwnComparisonOfACommittedDecision() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);
        String path = BASE + "/exercises/9/decisions/1/self-assessment";

        mockMvc.perform(post(path).cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assessments\":{\"read\":\"partly\",\"verify\":\"missed\"}}"))
                .andExpect(status().isNoContent());
        assertThat(loop.decision).hasValue(1);
        assertThat(loop.assessments.get()).containsEntry(
                ThinkingPractice.Step.READ, ThinkingPractice.SelfAssessment.PARTLY);

        loop.assessOutcome = ThinkingPractice.AssessmentOutcome.NOT_COMMITTED;
        mockMvc.perform(post(path).cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assessments\":{\"read\":\"partly\"}}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("practice_not_committed"));
        loop.assessOutcome = ThinkingPractice.AssessmentOutcome.NOT_FOUND;
        mockMvc.perform(post(path).cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assessments\":{\"read\":\"partly\"}}"))
                .andExpect(status().isNotFound());

        int calls = loop.calls.get();
        for (String body : List.of("{}", "{\"assessments\":{}}", "{\"assessments\":{\"read\":\"great\"}}",
                "{\"assessments\":{\"guess\":\"partly\"}}")) {
            mockMvc.perform(post(path).cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mockMvc.perform(post(path).cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assessments\":{\"read\":\"partly\"}}"))
                .andExpect(status().isForbidden());
        assertThat(loop.calls).hasValue(calls);
    }

    @Test
    void mapsDeniedOutcomesToSafeErrors() throws Exception {
        FakeLoop loop = new FakeLoop();
        MockMvc mockMvc = mockMvc(sealed -> connected(), loop);
        Map<PuzzleLoop.CommitOutcome, Integer> statuses = Map.of(
                PuzzleLoop.CommitOutcome.NOT_FOUND, 404,
                PuzzleLoop.CommitOutcome.FINISHED, 409,
                PuzzleLoop.CommitOutcome.ILLEGAL_MOVE, 400,
                PuzzleLoop.CommitOutcome.INVALID, 400);
        for (var entry : statuses.entrySet()) {
            loop.commitOutcome = entry.getKey();
            mockMvc.perform(post(BASE + "/exercises/9/decisions/0")
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(COMMIT_BODY))
                    .andExpect(status().is(entry.getValue()))
                    .andExpect(content().string(not(containsString("SECRET"))))
                    .andExpect(content().string(not(containsString("Ng5"))));
        }
        loop.failure = true;
        mockMvc.perform(get(BASE).cookie(SESSION))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("training_unavailable"));
    }

    private static MockMvc mockMvc(LichessSessionAuthorizer authorizer, PuzzleLoop loop) {
        return MockMvcBuilders.standaloneSetup(new PuzzleLoopController(authorizer, loop)).build();
    }

    private static LichessSessionAuthorization connected() {
        return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_private_token_123");
    }

    private static PuzzleLoop.Exercise exercise() {
        return exercise(0);
    }

    private static PuzzleLoop.Exercise exercise(int decision) {
        return new PuzzleLoop.Exercise(
                9, decision,
                "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
                "g8f6", "Nf6",
                "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
                ThinkingPractice.Orientation.WHITE,
                ThinkingPractice.ExerciseKind.INDEPENDENT,
                false,
                new PuzzleLoop.RatingRange(1500, 1899));
    }

    private static final class FakeLoop implements PuzzleLoop {

        final AtomicInteger calls = new AtomicInteger();
        final AtomicReference<String> account = new AtomicReference<>();
        final AtomicReference<RatingRange> range = new AtomicReference<>();
        final AtomicReference<ThinkingPractice.HelpLevel> helpLevel = new AtomicReference<>();
        final AtomicReference<ThinkingPractice.Response> response = new AtomicReference<>();
        final AtomicReference<Integer> decision = new AtomicReference<>();
        final AtomicReference<Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment>> assessments =
                new AtomicReference<>();
        ThinkingPractice.AssessmentOutcome assessOutcome = ThinkingPractice.AssessmentOutcome.SAVED;
        Optional<Exercise> current = Optional.empty();
        NextOutcome nextOutcome = NextOutcome.STARTED;
        CommitOutcome commitOutcome = CommitOutcome.COMMITTED;
        boolean last;
        boolean failure;

        @Override
        public Overview overview(String accountId) {
            record(accountId);
            if (failure) {
                throw new DataAccessResourceFailureException("SECRET database path");
            }
            return new Overview(3, 5, true, new Counts(2, 4, 1, 1), null);
        }

        @Override
        public NextResult next(String accountId, RatingRange range) {
            record(accountId);
            this.range.set(range);
            return result();
        }

        @Override
        public Optional<Exercise> current(String accountId) {
            record(accountId);
            return current;
        }

        @Override
        public CommitResult commit(
                String accountId, long exerciseId, int decisionIndex,
                ThinkingPractice.HelpLevel helpLevel, ThinkingPractice.Response response) {
            record(accountId);
            this.helpLevel.set(helpLevel);
            this.response.set(response);
            this.decision.set(decisionIndex);
            if (commitOutcome != CommitOutcome.COMMITTED) {
                return new CommitResult(commitOutcome, null);
            }
            return new CommitResult(CommitOutcome.COMMITTED, new Feedback(
                    exerciseId, decisionIndex, "f3g5", "Ng5",
                    ThinkingPractice.MoveResult.CHECKED_ANSWER,
                    ThinkingPractice.ExerciseKind.INDEPENDENT,
                    List.of("f3g5"), List.of("Ng5"),
                    List.of("f3g5", "d7d5"), List.of("Ng5", "d5"),
                    last ? null : exercise(decisionIndex + 1),
                    last ? new SourceReveal(Source.LIBRARY, null, null, null, null, null, null,
                            "Ab12C", 1620, List.of("fork"), "https://lichess.org/abcd1234") : null));
        }

        @Override
        public ThinkingPractice.AssessmentOutcome assess(
                String accountId, long exerciseId, int decisionIndex,
                Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments) {
            record(accountId);
            this.decision.set(decisionIndex);
            this.assessments.set(assessments);
            return assessOutcome;
        }

        @Override
        public NextResult tryAgain(String accountId, long exerciseId) {
            record(accountId);
            return result();
        }

        private NextResult result() {
            return nextOutcome == NextOutcome.STARTED
                    ? new NextResult(NextOutcome.STARTED, exercise())
                    : new NextResult(nextOutcome, null);
        }

        private void record(String accountId) {
            calls.incrementAndGet();
            account.set(accountId);
        }
    }
}
