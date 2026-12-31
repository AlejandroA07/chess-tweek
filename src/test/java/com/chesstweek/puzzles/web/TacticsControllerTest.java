package com.chesstweek.puzzles.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.Tactics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TacticsControllerTest {

    private static final Tactics.Band FROM_1500 = new Tactics.Band(1500, 1550);

    private static final jakarta.servlet.http.Cookie SESSION =
            new jakarta.servlet.http.Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final String BASE = "/api/training/puzzles/tactics";
    private static final String PIN = BASE + "/pin/rook/takes/1500-1550/pieces";
    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    private final FakeTactics tactics = new FakeTactics();

    @Test
    void listsTheSizesOfEveryChoice() throws Exception {
        mockMvc(connected()).perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.sizes.length()").value(2))
                .andExpect(jsonPath("$.sizes[0].tactic").value("fork"))
                .andExpect(jsonPath("$.sizes[0].first").value("queen"))
                .andExpect(jsonPath("$.sizes[0].second").doesNotExist())
                .andExpect(jsonPath("$.sizes[0].band").value("1500-1550"))
                .andExpect(jsonPath("$.sizes[0].low").value(1500))
                .andExpect(jsonPath("$.sizes[0].high").value(1550))
                .andExpect(jsonPath("$.sizes[0].puzzles").value(892))
                .andExpect(jsonPath("$.sizes[1].second").value("takes"));
    }

    @Test
    void showsThePresentSetOfAChoiceAndNoneBeforeTheFirst() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(get(PIN + "/set").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.set.number").value(2))
                .andExpect(jsonPath("$.set.puzzles").value(20))
                .andExpect(jsonPath("$.set.started").value(7))
                .andExpect(jsonPath("$.set.clean").value(5));
        assertThat(tactics.accounts).containsExactly("owner-id");
        assertThat(tactics.choices).containsExactly(new Tactics.Choice("pin", "rook", "takes", FROM_1500, Tactics.Order.PIECES));

        // A choice left open is mixed, for every tactic, also at every rating.
        for (String tactic : Tactics.TACTICS) {
            mockMvc.perform(get(BASE + "/" + tactic + "/mixed/mixed/all/random/set").cookie(SESSION))
                    .andExpect(status().isOk());
            assertThat(tactics.choices).last().isEqualTo(new Tactics.Choice(tactic, null, null, null, Tactics.Order.RANDOM));
        }

        tactics.set = Optional.empty();
        mockMvc.perform(get(PIN + "/set").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.set").isEmpty());
    }

    @Test
    void startsTheNextPuzzleWithoutRevealingTheSolutionAndDrawsASet() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(post(PIN + "/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.attempt.attemptId").value(7))
                .andExpect(jsonPath("$.attempt.rating").value(1588))
                .andExpect(jsonPath("$.set.started").value(7))
                .andExpect(content().string(not(containsString("e7f5"))));
        for (var refusal : List.of(
                List.of(Tactics.NextOutcome.SET_COMPLETE, 409, "ladder_complete"),
                List.of(Tactics.NextOutcome.ALL_MASTERED, 409, "no_puzzle_available"),
                List.of(Tactics.NextOutcome.NOT_FOUND, 404, "pattern_not_found"))) {
            tactics.outcome = (Tactics.NextOutcome) refusal.get(0);
            mockMvc.perform(post(PIN + "/attempts").cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().is((Integer) refusal.get(1)))
                    .andExpect(jsonPath("$.error").value(refusal.get(2)));
        }

        mockMvc.perform(post(PIN + "/sets").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        tactics.drawn = Tactics.NewSet.ALL_MASTERED;
        mockMvc.perform(post(PIN + "/sets").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("no_puzzle_available"));
        tactics.drawn = Tactics.NewSet.NOT_FOUND;
        mockMvc.perform(post(PIN + "/sets").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
    }

    @Test
    void rejectsInvalidInputBeforeAuthorizingOrActing() throws Exception {
        var authorizations = new AtomicInteger();
        MockMvc mockMvc = mockMvc(counting(authorizations));
        for (String choice : List.of(
                "/smotheredMate/mixed/mixed/1500-1550/pieces", "/Fork/mixed/mixed/1500-1550/pieces",
                "/fork%27/mixed/mixed/1500-1550/pieces", "/fork/Queen/mixed/1500-1550/pieces",
                "/fork/q/mixed/1500-1550/pieces", "/fork/queen%20/mixed/1500-1550/pieces",
                "/fork/" + "q".repeat(21) + "/mixed/1500-1550/pieces", "/fork/mixed/n%3Ckq/1500-1550/pieces",
                "/fork/mixed/mixed/1500-1700/pieces", "/fork/mixed/mixed/1550-1500/pieces",
                "/fork/mixed/mixed/1525-1575/pieces", "/fork/mixed/mixed/01500-1550/pieces",
                "/fork/mixed/mixed/All/pieces", "/fork/mixed/mixed/all/plies", "/fork/mixed/mixed/all/PIECES")) {
            for (String action : List.of("/attempts", "/sets")) {
                mockMvc.perform(post(BASE + choice + action).cookie(SESSION).header("Origin", ORIGIN))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            mockMvc.perform(get(BASE + choice + "/set").cookie(SESSION))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        assertThat(authorizations).hasValue(0);
        assertThat(tactics.calls).hasValue(0);
    }

    @Test
    void refusesCrossOriginWritesAndDisconnectedSessionsBeforeActing() throws Exception {
        var authorizations = new AtomicInteger();
        MockMvc mockMvc = mockMvc(counting(authorizations));
        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(false));
        for (String action : List.of("/attempts", "/sets")) {
            mockMvc.perform(post(PIN + action).cookie(SESSION).header("Origin", "https://example.com"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post(PIN + action).cookie(SESSION))
                    .andExpect(status().isForbidden());
            disconnected.perform(post(PIN + action).cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error").value("not_connected"));
        }
        assertThat(authorizations).hasValue(0);
        for (String path : List.of(BASE, PIN + "/set")) {
            disconnected.perform(get(path).cookie(SESSION))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error").value("not_connected"));
        }
        assertThat(tactics.calls).hasValue(0);

        tactics.failure = new IllegalStateException("storage");
        mockMvc(connected()).perform(post(PIN + "/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("training_unavailable"));
    }

    private MockMvc mockMvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new TacticsController(authorizer, tactics)).build();
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    }

    private static LichessSessionAuthorizer counting(AtomicInteger authorizations) {
        return sealed -> {
            authorizations.incrementAndGet();
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private static final class FakeTactics implements Tactics {

        final List<String> accounts = new ArrayList<>();
        final List<Choice> choices = new ArrayList<>();
        final AtomicInteger calls = new AtomicInteger();
        Optional<SetState> set = Optional.of(new SetState(2, 20, 7, 5));
        NextOutcome outcome = NextOutcome.STARTED;
        NewSet drawn = NewSet.DRAWN;
        RuntimeException failure;

        @Override
        public List<Size> sizes() {
            calls.incrementAndGet();
            return List.of(new Size("fork", "queen", null, FROM_1500, 892),
                    new Size("pin", "rook", "takes", FROM_1500, 40));
        }

        @Override
        public Optional<SetState> set(String accountId, Choice choice) {
            act(accountId, choice);
            return set;
        }

        @Override
        public Next next(String accountId, Choice choice) {
            act(accountId, choice);
            if (outcome != NextOutcome.STARTED) {
                return new Next(outcome, null, null);
            }
            return new Next(NextOutcome.STARTED,
                    new PuzzleTraining.Attempt(7, 11, "4p7AO", FEN, "b1f5", 1588, 2, 30_000, null), set.orElseThrow());
        }

        @Override
        public NewSet newSet(String accountId, Choice choice) {
            act(accountId, choice);
            return drawn;
        }

        private void act(String accountId, Choice choice) {
            calls.incrementAndGet();
            accounts.add(accountId);
            choices.add(choice);
            if (failure != null) {
                throw failure;
            }
        }
    }
}
