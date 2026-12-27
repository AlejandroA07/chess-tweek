package com.chesstweek.puzzles.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.puzzles.api.OpeningsPuzzles.PackageEntry;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OpeningsPuzzlesControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String FEN = "6k1/5ppp/8/8/8/6Q1/5PPP/6K1 w - - 0 1";
    private static final String BASE = "/api/training/openings-puzzles";
    private static final String CARO_KANN = "Caro-Kann_Defense";
    private static final String ADVANCE = "Caro-Kann_Defense_Advance_Variation";
    private static final OpeningsPuzzles.Opening OPENING =
            new OpeningsPuzzles.Opening(CARO_KANN, "Caro-Kann Defense", Color.BLACK);
    private static final OpeningsPuzzles.Variation VARIATION = new OpeningsPuzzles.Variation(
            ADVANCE, "Caro-Kann Defense: Advance Variation", List.of(
                    new PackageEntry(Phase.OPENING, 40, 10, 5),
                    new PackageEntry(Phase.MIDDLEGAME, 3, 3, 3)));

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private OpeningsPuzzles.Next next = new OpeningsPuzzles.Next(OpeningsPuzzles.NextOutcome.STARTED,
            new PuzzleTraining.Attempt(7, 11, "L0001", FEN, "g3f3", 1750, 2, 30_000, null),
            11, new PackageEntry(Phase.OPENING, 40, 10, 5));
    private boolean preparing;

    @Test
    void listsTheOpeningsWithPercentages() throws Exception {
        mvc(connected()).perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preparing").value(false))
                .andExpect(jsonPath("$.low").value(1450))
                .andExpect(jsonPath("$.high").value(1650))
                .andExpect(jsonPath("$.openings[0].key").value(CARO_KANN))
                .andExpect(jsonPath("$.openings[0].name").value("Caro-Kann Defense"))
                .andExpect(jsonPath("$.openings[0].side").value("black"))
                .andExpect(jsonPath("$.openings[0].percentDone").value(30))
                .andExpect(jsonPath("$.openings[0].variations[0].key").value(ADVANCE))
                .andExpect(jsonPath("$.openings[0].variations[0].puzzles").value(43))
                // The average of the two packages: (25 + 100) / 2.
                .andExpect(jsonPath("$.openings[0].variations[0].percentDone").value(62))
                .andExpect(jsonPath("$.openings[0].variations[0].packages[0].phase").value("opening"))
                .andExpect(jsonPath("$.openings[0].variations[0].packages[0].percentDone").value(25))
                .andExpect(jsonPath("$.openings[0].variations[0].packages[0].percentSolvedClean").value(12))
                .andExpect(jsonPath("$.openings[0].variations[0].packages.length()").value(2));
        assertThat(calls).containsExactly("overview owner-id");
    }

    @Test
    void saysWhenTheIndexIsBeingBuiltAfterStartup() throws Exception {
        preparing = true;
        MockMvc mockMvc = mvc(connected());
        mockMvc.perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preparing").value(true));
        mockMvc.perform(get(BASE + "/" + CARO_KANN + "/" + ADVANCE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preparing").value(true));
    }

    @Test
    void returnsAVariationWithItsStartingPosition() throws Exception {
        mvc(connected()).perform(get(BASE + "/" + CARO_KANN + "/" + ADVANCE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preparing").value(false))
                .andExpect(jsonPath("$.opening.side").value("black"))
                .andExpect(jsonPath("$.variation.name").value("Caro-Kann Defense: Advance Variation"))
                .andExpect(jsonPath("$.startingLine[0].uci").value("e2e4"))
                .andExpect(jsonPath("$.startingLine[0].san").value("e4"))
                .andExpect(jsonPath("$.startingLine[4].san").value("e5"))
                .andExpect(jsonPath("$.startingFen").value("rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3"));

        mvc(connected()).perform(get(BASE + "/Sicilian_Defense/Sicilian_Defense").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
    }

    @Test
    void startsAndRestartsAPackage() throws Exception {
        mvc(connected()).perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.attempt.attemptId").value(7))
                .andExpect(jsonPath("$.attempt.solution").doesNotExist())
                .andExpect(jsonPath("$.position").value(11))
                .andExpect(jsonPath("$.progress.percentDone").value(25));

        next = new OpeningsPuzzles.Next(OpeningsPuzzles.NextOutcome.COMPLETE, null, 0, null);
        mvc(connected()).perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/middlegame/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("ladder_complete"));

        next = new OpeningsPuzzles.Next(OpeningsPuzzles.NextOutcome.NOT_FOUND, null, 0, null);
        mvc(connected()).perform(post(BASE + "/Sicilian_Defense/Sicilian_Defense/opening/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound());

        mvc(connected()).perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/middlegame/restart")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        mvc(connected()).perform(post(BASE + "/Sicilian_Defense/Sicilian_Defense/middlegame/restart")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound());
        assertThat(calls).containsExactly(
                "next owner-id " + CARO_KANN + " " + ADVANCE + " OPENING",
                "next owner-id " + CARO_KANN + " " + ADVANCE + " MIDDLEGAME",
                "next owner-id Sicilian_Defense Sicilian_Defense OPENING",
                "restart owner-id " + CARO_KANN + " " + ADVANCE + " MIDDLEGAME",
                "restart owner-id Sicilian_Defense Sicilian_Defense MIDDLEGAME");
    }

    @Test
    void validatesBeforeTheSessionAndRefusesCrossOriginWrites() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(get(BASE + "/" + CARO_KANN + "/bad key").cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(get(BASE + "/bad key/" + ADVANCE).cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(post(BASE + "/bad%27key/" + ADVANCE + "/opening/restart").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        mvc.perform(get(BASE + "/" + CARO_KANN + "/" + "a".repeat(121)).cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening2/attempts").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        // Endgame packages were dropped (owner decision, 2026-12-10).
        mvc.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/endgame/attempts").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        mvc.perform(post(BASE + "/" + CARO_KANN + "/bad%27key/opening/attempts").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        mvc.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening/restart").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isNoContent());
        calls.clear();
        authorizations.clear();
        mvc.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening/attempts").cookie(SESSION))
                .andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening/restart").cookie(SESSION)
                .header("Origin", "http://evil.example")).andExpect(status().isForbidden());
        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();

        MockMvc disconnected = mvc(sealed -> LichessSessionAuthorization.disconnected(false));
        disconnected.perform(get(BASE).cookie(SESSION)).andExpect(status().isUnauthorized());
        disconnected.perform(get(BASE + "/" + CARO_KANN + "/" + ADVANCE).cookie(SESSION)).andExpect(status().isUnauthorized());
        for (String action : List.of("attempts", "restart")) {
            disconnected.perform(post(BASE + "/" + CARO_KANN + "/" + ADVANCE + "/opening/" + action).cookie(SESSION)
                    .header("Origin", ORIGIN)).andExpect(status().isUnauthorized());
        }
        assertThat(calls).isEmpty();
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        OpeningsPuzzles puzzles = new OpeningsPuzzles() {
            @Override
            public Overview overview(String accountId) {
                calls.add("overview " + accountId);
                return new Overview(1450, 1650, List.of(
                        new OpeningEntry(OPENING, List.of(VARIATION))));
            }

            @Override
            public boolean preparing() {
                return preparing;
            }

            @Override
            public Optional<VariationDetail> variation(String accountId, String opening, String key) {
                calls.add("variation " + accountId + " " + opening + " " + key);
                return key.equals(ADVANCE)
                        ? Optional.of(new VariationDetail(OPENING,
                                new PuzzleLibraryFilter.Range(1600, 2000), VARIATION,
                                List.of("e2e4", "c7c6", "d2d4", "d7d5", "e4e5")))
                        : Optional.empty();
            }

            @Override
            public Next next(String accountId, String opening, String key, Phase phase) {
                calls.add("next " + accountId + " " + opening + " " + key + " " + phase);
                return next;
            }

            @Override
            public boolean restart(String accountId, String opening, String key, Phase phase) {
                calls.add("restart " + accountId + " " + opening + " " + key + " " + phase);
                return key.equals(ADVANCE);
            }
        };
        return MockMvcBuilders.standaloneSetup(new OpeningsPuzzlesController(authorizer, puzzles)).build();
    }
}
