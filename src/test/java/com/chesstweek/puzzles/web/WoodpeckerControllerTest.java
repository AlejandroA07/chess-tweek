package com.chesstweek.puzzles.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.puzzles.api.Woodpecker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class WoodpeckerControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String FEN = "6k1/5ppp/8/8/8/6Q1/5PPP/6K1 w - - 0 1";
    private static final String BASE = "/api/training/woodpecker";
    private static final Instant DAY = Instant.parse("2026-12-26T10:00:00Z");
    private static final Woodpecker.Result RESULT = new Woodpecker.Result(
            List.of("g3b8"), 0, 1, 4_000, 1420, List.of("fork"), "https://lichess.org/abc", false);

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private Woodpecker.CreateOutcome created = Woodpecker.CreateOutcome.CREATED;
    private Woodpecker.Opened opened = new Woodpecker.Opened(Woodpecker.OpenOutcome.OPENED,
            new Woodpecker.Attempt(7, FEN, "g8g7", 2, 35, 500));
    private Woodpecker.Step step = new Woodpecker.Step(Woodpecker.StepOutcome.CORRECT, "g8f8", null);
    private boolean found = true;

    @Test
    void showsEverySetWithItsCycles() throws Exception {
        mvc(connected()).perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.low").value(1400))
                .andExpect(jsonPath("$.high").value(1450))
                .andExpect(jsonPath("$.library").value("ready"))
                .andExpect(jsonPath("$.kinds[0].kind").value("mixed"))
                .andExpect(jsonPath("$.kinds[0].current.id").value(3))
                .andExpect(jsonPath("$.kinds[0].current.status").value("solving"))
                .andExpect(jsonPath("$.kinds[0].current.cycles[0].startedAt").value("2026-12-26T10:00:00Z"))
                .andExpect(jsonPath("$.kinds[0].current.cycles[0].finishedAt").isEmpty())
                .andExpect(jsonPath("$.kinds[0].current.cycles[0].done").value(34))
                .andExpect(jsonPath("$.kinds[0].earlier").isEmpty());
        mvc(connected()).perform(get(BASE + "/sets/3/themes").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.themes[0].theme").value("fork"))
                .andExpect(jsonPath("$.themes[0].solved").value(9));
        found = false;
        mvc(connected()).perform(get(BASE + "/sets/4/themes").cookie(SESSION)).andExpect(status().isNotFound());
        assertThat(calls).containsExactly("overview owner-id", "themes owner-id 3", "themes owner-id 4");
    }

    @Test
    void makesASetAndStartsACycle() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(write("/middlegame/sets")).andExpect(status().isOk())
                .andExpect(jsonPath("$.kinds[0].kind").value("mixed"));
        created = Woodpecker.CreateOutcome.LIBRARY_NOT_READY;
        mvc.perform(write("/mixed/sets")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("woodpecker_library_not_ready"));
        created = Woodpecker.CreateOutcome.NO_PUZZLES;
        mvc.perform(write("/opening/sets")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("no_puzzle_available"));
        mvc.perform(write("/sets/3/cycles")).andExpect(status().isOk());
        found = false;
        mvc.perform(write("/sets/3/cycles")).andExpect(status().isNotFound());
    }

    @Test
    void anOpenPuzzleSaysNothingAboutItsSolution() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(write("/sets/3/attempts")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.attemptId").value(7))
                .andExpect(jsonPath("$.position").value(35))
                // Exactly the approved fields: no theme, rating, opening or number of moves.
                .andExpect(jsonPath("$.length()").value(6));
        mvc.perform(write("/attempts/7/moves").content("{\"move\": \"g3b8\"}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("correct"))
                .andExpect(jsonPath("$.opponentReply").value("g8f8"))
                .andExpect(jsonPath("$.result").isEmpty());
        step = new Woodpecker.Step(Woodpecker.StepOutcome.MISSED, null, RESULT);
        mvc.perform(write("/attempts/7/solution")).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("missed"))
                .andExpect(jsonPath("$.result.remainingMoves[0]").value("g3b8"))
                .andExpect(jsonPath("$.result.rating").value(1420));
        mvc.perform(write("/attempts/7/clock").content("{\"paused\": true}")).andExpect(status().isNoContent());

        opened = new Woodpecker.Opened(Woodpecker.OpenOutcome.CYCLE_OVER, null);
        mvc.perform(write("/sets/3/attempts")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("session_complete"));
        opened = new Woodpecker.Opened(Woodpecker.OpenOutcome.NOT_FOUND, null);
        mvc.perform(write("/sets/3/attempts")).andExpect(status().isNotFound());
        step = new Woodpecker.Step(Woodpecker.StepOutcome.ILLEGAL, null, null);
        mvc.perform(write("/attempts/7/moves").content("{\"move\": \"a1a1\"}")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("illegal_training_move"));
        step = new Woodpecker.Step(Woodpecker.StepOutcome.PAUSED, null, null);
        mvc.perform(write("/attempts/7/moves").content("{\"move\": \"g3b8\"}")).andExpect(status().isConflict());
        step = new Woodpecker.Step(Woodpecker.StepOutcome.NOT_FOUND, null, null);
        mvc.perform(write("/attempts/7/solution")).andExpect(status().isNotFound());
        found = false;
        mvc.perform(write("/attempts/7/clock").content("{\"paused\": true}")).andExpect(status().isNotFound());
    }

    @Test
    void refusesBadInputForeignOriginsAndLostSessions() throws Exception {
        MockMvc mvc = mvc(connected());
        for (String path : List.of("/endgame/sets", "/sets/0/cycles", "/sets/-1/attempts", "/attempts/0/solution",
                "/attempts/7/moves", "/attempts/7/clock")) {
            mvc.perform(write(path)).andExpect(status().isBadRequest());
        }
        mvc.perform(write("/attempts/7/moves").content("{\"move\": \"g3b8; DROP\"}")).andExpect(status().isBadRequest());
        mvc.perform(write("/attempts/7/clock").content("{}")).andExpect(status().isBadRequest());
        assertThat(calls).isEmpty();

        authorizations.clear();
        List<MockHttpServletRequestBuilder> writes = List.of(
                post(BASE + "/mixed/sets"), post(BASE + "/sets/3/cycles"), post(BASE + "/sets/3/attempts"),
                post(BASE + "/attempts/7/moves").contentType(MediaType.APPLICATION_JSON).content("{\"move\": \"g3b8\"}"),
                post(BASE + "/attempts/7/solution"),
                post(BASE + "/attempts/7/clock").contentType(MediaType.APPLICATION_JSON).content("{\"paused\": true}"));
        for (MockHttpServletRequestBuilder write : writes) {
            mvc.perform(write.cookie(SESSION)).andExpect(status().isForbidden());
        }
        assertThat(authorizations).isEmpty();

        MockMvc disconnected = mvc(sealed -> LichessSessionAuthorization.disconnected(false));
        disconnected.perform(get(BASE).cookie(SESSION)).andExpect(status().isUnauthorized());
        disconnected.perform(get(BASE + "/sets/3/themes").cookie(SESSION)).andExpect(status().isUnauthorized());
        for (MockHttpServletRequestBuilder write : writes) {
            disconnected.perform(write.header("Origin", ORIGIN)).andExpect(status().isUnauthorized());
        }
        assertThat(calls).isEmpty();
    }

    private static MockHttpServletRequestBuilder write(String path) {
        return post(BASE + path).cookie(SESSION).header("Origin", ORIGIN).contentType(MediaType.APPLICATION_JSON);
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.local("owner-id");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        Woodpecker woodpecker = new Woodpecker() {
            @Override
            public Overview overview(String accountId) {
                calls.add("overview " + accountId);
                return new Overview(1400, 1450, Library.READY, List.of(new KindEntry(Kind.MIXED,
                        new SetEntry(3, 1400, 1450, 500, DAY, Status.SOLVING, false, List.of(new CycleEntry(
                                1, 28, null, DAY, null, 2, 34, 30, 60, 70, 90_000))), List.of())));
            }

            @Override
            public CreateOutcome create(String accountId, Kind kind) {
                calls.add("create " + accountId + " " + kind);
                return created;
            }

            @Override
            public boolean startCycle(String accountId, long setId) {
                calls.add("cycle " + accountId + " " + setId);
                return found;
            }

            @Override
            public Opened open(String accountId, long setId) {
                calls.add("open " + accountId + " " + setId);
                return opened;
            }

            @Override
            public Step move(String accountId, long attemptId, String moveUci) {
                calls.add("move " + accountId + " " + attemptId + " " + moveUci);
                return step;
            }

            @Override
            public Step giveUp(String accountId, long attemptId) {
                calls.add("solution " + accountId + " " + attemptId);
                return step;
            }

            @Override
            public boolean pause(String accountId, long attemptId, boolean paused) {
                calls.add("pause " + accountId + " " + attemptId + " " + paused);
                return found;
            }

            @Override
            public Optional<List<ThemeResult>> themes(String accountId, long setId) {
                calls.add("themes " + accountId + " " + setId);
                return found ? Optional.of(List.of(new ThemeResult(1, "fork", 10, 9))) : Optional.empty();
            }
        };
        return MockMvcBuilders.standaloneSetup(new WoodpeckerController(authorizer, woodpecker)).build();
    }
}
