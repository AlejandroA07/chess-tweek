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
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class VariationPuzzlesControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String FEN = "6k1/5ppp/8/8/8/6Q1/5PPP/6K1 w - - 0 1";
    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    /** 1. e4 c6 2. d4 d5 3. e5 Bf5: deep enough for the Advance Variation's name. */
    private static final String ADVANCE = "e2e4,c7c6,d2d4,d7d5,e4e5,c8f5";
    private static final VariationPuzzles.Source SOURCE = new VariationPuzzles.Source(
            VariationPuzzles.Kind.VARIATION, "Caro-Kann_Defense_Advance_Variation", "Caro-Kann Defense: Advance Variation");

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private VariationPuzzles.Next next = new VariationPuzzles.Next(VariationPuzzles.NextOutcome.STARTED,
            new PuzzleTraining.Attempt(7, 11, "L0001", FEN, "g3f3", 2150, 2, 30_000, null),
            new VariationPuzzles.Progress(1, 2150));

    @Test
    void namesTheVariationOfflineAndReturnsItsPackages() throws Exception {
        // The deepest named position along the line names the variation.
        String expected = null;
        for (ExplorerLine.Step step : ExplorerLine.play(ExplorerPosition.parse(START).orElseThrow(),
                List.of(ADVANCE.split(","))).orElseThrow().steps()) {
            expected = OpeningTable.bundled().at(step.position()).map(OpeningTable.Opening::name).orElse(expected);
        }
        assertThat(expected).startsWith("Caro-Kann Defense: Advance Variation");

        mvc(connected()).perform(get("/api/study/puzzles").param("moves", ADVANCE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opening").value(expected))
                .andExpect(jsonPath("$.source.kind").value("opening_variation"))
                .andExpect(jsonPath("$.source.key").value("Caro-Kann_Defense_Advance_Variation"))
                .andExpect(jsonPath("$.packages[0].phase").value("opening"))
                .andExpect(jsonPath("$.packages[0].low").value(1800))
                .andExpect(jsonPath("$.packages[0].high").value(2200))
                .andExpect(jsonPath("$.packages[0].puzzles").value(40))
                .andExpect(jsonPath("$.packages[0].progress.presented").value(3))
                .andExpect(jsonPath("$.packages[1].progress").isEmpty());
        assertThat(calls).containsExactly("packages owner-id " + expected);
    }

    @Test
    void saysWhenNoOpeningIsNamedOrTheLibraryHasNone() throws Exception {
        mvc(connected()).perform(get("/api/study/puzzles").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opening").isEmpty())
                .andExpect(jsonPath("$.source").isEmpty())
                .andExpect(jsonPath("$.packages.length()").value(0));
        mvc(connected()).perform(get("/api/study/puzzles").param("moves", "g1f3,g8f6").cookie(SESSION))
                .andExpect(jsonPath("$.source").isEmpty());
    }

    @Test
    void startsAndRestartsAPackage() throws Exception {
        mvc(connected()).perform(post("/api/study/puzzles/opening_variation/Caro-Kann_Defense_Advance_Variation/opening/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.attempt.attemptId").value(7))
                .andExpect(jsonPath("$.attempt.solution").doesNotExist())
                .andExpect(jsonPath("$.progress.lastRating").value(2150));

        next = new VariationPuzzles.Next(VariationPuzzles.NextOutcome.COMPLETE, null, null);
        mvc(connected()).perform(post("/api/study/puzzles/opening_family/Caro-Kann_Defense/middlegame/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("ladder_complete"));

        mvc(connected()).perform(post("/api/study/puzzles/opening_family/Caro-Kann_Defense/middlegame/restart")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        assertThat(calls).containsExactly(
                "next owner-id VARIATION Caro-Kann_Defense_Advance_Variation OPENING",
                "next owner-id FAMILY Caro-Kann_Defense MIDDLEGAME",
                "restart owner-id FAMILY Caro-Kann_Defense MIDDLEGAME");
    }

    @Test
    void validatesBeforeTheSessionAndRefusesCrossOriginWrites() throws Exception {
        MockMvc mvc = mvc(connected());
        mvc.perform(get("/api/study/puzzles").param("moves", "e2e5").cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/study/puzzles").param("from", "nonsense").cookie(SESSION)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/study/puzzles/theme/fork/opening/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/study/puzzles/opening_family/Caro-Kann_Defense/endgame/attempts").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/study/puzzles/opening_family/bad%20key/opening/attempts").cookie(SESSION)
                .header("Origin", ORIGIN)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/study/puzzles/opening_family/Caro-Kann_Defense/opening/attempts").cookie(SESSION))
                .andExpect(status().isForbidden());
        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();

        mvc(sealed -> LichessSessionAuthorization.disconnected(false))
                .perform(get("/api/study/puzzles").cookie(SESSION))
                .andExpect(status().isUnauthorized());
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        VariationPuzzles puzzles = new VariationPuzzles() {
            @Override
            public Optional<Packages> packages(String accountId, String openingName) {
                calls.add("packages " + accountId + " " + openingName);
                if (!openingName.startsWith("Caro-Kann")) {
                    return Optional.empty();
                }
                return Optional.of(new Packages(SOURCE, new PuzzleLibraryFilter.Range(1800, 2200), List.of(
                        new PackageEntry(Phase.OPENING, 40, new Progress(3, 2100)),
                        new PackageEntry(Phase.MIDDLEGAME, 12, null))));
            }

            @Override
            public Next next(String accountId, Source source, Phase phase) {
                calls.add("next " + accountId + " " + source.kind() + " " + source.key() + " " + phase);
                return next;
            }

            @Override
            public boolean restart(String accountId, Source source, Phase phase) {
                calls.add("restart " + accountId + " " + source.kind() + " " + source.key() + " " + phase);
                return true;
            }
        };
        return MockMvcBuilders.standaloneSetup(new VariationPuzzlesController(authorizer, puzzles)).build();
    }
}
