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
import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleTraining;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PatternFamilyControllerTest {

    private static final PatternFamilies.Band FROM_1500 = new PatternFamilies.Band(1500, 1700);
    private static final PatternFamilies.Band FROM_1900 = new PatternFamilies.Band(1900, 2100);
    private static final PatternFamilies.Band FROM_2100 = new PatternFamilies.Band(2100, 2300);

    private static final jakarta.servlet.http.Cookie SESSION =
            new jakarta.servlet.http.Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final String BASE = "/api/training/puzzles/families";
    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";
    private static final String FAMILY = "qxc.kx_n-kq";

    private final FakeFamilies families = new FakeFamilies();

    @Test
    void listsEveryMotifsFamiliesAndOneFamilyWithItsPackages() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(get(BASE).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.motifs.length()").value(2))
                .andExpect(jsonPath("$.motifs[0].motif").value("fork"))
                .andExpect(jsonPath("$.motifs[0].families[0].key").value(FAMILY))
                .andExpect(jsonPath("$.motifs[0].families[0].puzzles").value(1_814))
                .andExpect(jsonPath("$.motifs[0].families[0].packages[0].key").value("1500-1700"))
                .andExpect(jsonPath("$.motifs[0].families[0].packages[0].low").value(1500))
                .andExpect(jsonPath("$.motifs[0].families[0].packages[0].high").value(1700))
                .andExpect(jsonPath("$.motifs[0].families[0].packages[0].puzzles").value(892))
                .andExpect(jsonPath("$.motifs[1].motif").value("smotheredMate"));

        mockMvc.perform(get(BASE + "/fork/" + FAMILY).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.key").value(FAMILY))
                .andExpect(jsonPath("$.packages.length()").value(2))
                .andExpect(jsonPath("$.packages[0].key").value("1500-1700"))
                .andExpect(jsonPath("$.packages[0].puzzles").value(892))
                .andExpect(jsonPath("$.packages[0].progress.presented").value(12))
                .andExpect(jsonPath("$.packages[0].progress.lastRating").value(1588))
                .andExpect(jsonPath("$.packages[1].key").value("1900-2100"))
                .andExpect(jsonPath("$.packages[1].progress").doesNotExist())
                .andExpect(jsonPath("$.targetGroups").value(9))
                .andExpect(jsonPath("$.exactGroups").value(120));
        assertThat(families.accounts).containsExactly("owner-id");

        // A Lichess Theme key can hold capitals and digits after its first letter.
        for (String motif : PatternFamilies.MOTIFS) {
            mockMvc.perform(get(BASE + "/" + motif + "/" + PatternFamilies.themeFamily(motif)).cookie(SESSION))
                    .andExpect(status().isOk());
        }

        families.missing = true;
        mockMvc.perform(get(BASE + "/pin/rook-wins").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
        mockMvc.perform(get(BASE + "/fork/q-kr").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
    }

    @Test
    void listsTheGroupsInsideAFamily() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(get(BASE + "/fork/knight/groups").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.motif").value("fork"))
                .andExpect(jsonPath("$.key").value("knight"))
                .andExpect(jsonPath("$.targets[0].key").value("n-kq"))
                .andExpect(jsonPath("$.targets[0].puzzles").value(892))
                .andExpect(jsonPath("$.exact[0].key").value(FAMILY))
                .andExpect(jsonPath("$.exact[0].packages[0].key").value("1500-1700"));

        families.missing = true;
        mockMvc.perform(get(BASE + "/fork/dragon/groups").cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
    }

    @Test
    void startsTheNextPuzzleWithoutRevealingTheSolutionAndRestartsAPackage() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(post(BASE + "/fork/" + FAMILY + "/1500-1700/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.attempt.attemptId").value(7))
                .andExpect(jsonPath("$.attempt.rating").value(1588))
                .andExpect(jsonPath("$.progress.presented").value(13))
                .andExpect(content().string(not(containsString("e7f5"))));
        assertThat(families.bands).containsExactly(FROM_1500);
        assertThat(families.keys).containsExactly(FAMILY);

        families.outcome = PatternFamilies.NextOutcome.COMPLETE;
        mockMvc.perform(post(BASE + "/fork/" + FAMILY + "/1500-1700/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("ladder_complete"));
        families.outcome = PatternFamilies.NextOutcome.NOT_FOUND;
        mockMvc.perform(post(BASE + "/fork/q-kr/1500-1700/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));

        mockMvc.perform(post(BASE + "/fork/" + FAMILY + "/2100-2300/restart").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        assertThat(families.bands).last().isEqualTo(FROM_2100);
        families.missing = true;
        mockMvc.perform(post(BASE + "/fork/q-kr/2100-2300/restart").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("pattern_not_found"));
    }

    @Test
    void rejectsInvalidInputBeforeAuthorizingOrActing() throws Exception {
        var authorizations = new AtomicInteger();
        MockMvc mockMvc = mockMvc(counting(authorizations));
        for (String path : List.of(
                "/fork/" + FAMILY + "/1500-1750/attempts", "/fork/" + FAMILY + "/1700-1500/restart",
                "/fork/" + FAMILY + "/1525-1700/attempts", "/fork/" + FAMILY + "/01500-1700/restart",
                "/fork/N-KQ/1500-1700/attempts", "/fork/n%20kq/1500-1700/attempts",
                "/fork/" + "n".repeat(401) + "/1500-1700/attempts", "/Fork/" + FAMILY + "/1500-1700/restart")) {
            mockMvc.perform(post(BASE + path).cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        mockMvc.perform(get(BASE + "/fork%27/knight").cookie(SESSION))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get(BASE + "/fork/n%3Ckq").cookie(SESSION))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get(BASE + "/fork/N-KQ/groups").cookie(SESSION))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get(BASE + "/Fork/knight/groups").cookie(SESSION))
                .andExpect(status().isBadRequest());
        assertThat(authorizations).hasValue(0);
        assertThat(families.calls).hasValue(0);
    }

    @Test
    void refusesCrossOriginWritesAndDisconnectedSessionsBeforeActing() throws Exception {
        var authorizations = new AtomicInteger();
        MockMvc mockMvc = mockMvc(counting(authorizations));
        for (String path : List.of(
                "/fork/" + FAMILY + "/1500-1700/attempts", "/fork/" + FAMILY + "/1500-1700/restart")) {
            mockMvc.perform(post(BASE + path).cookie(SESSION).header("Origin", "https://example.com"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post(BASE + path).cookie(SESSION))
                    .andExpect(status().isForbidden());
        }
        assertThat(authorizations).hasValue(0);

        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(false));
        disconnected.perform(get(BASE).cookie(SESSION))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        disconnected.perform(get(BASE + "/fork/" + FAMILY).cookie(SESSION))
                .andExpect(status().isUnauthorized());
        disconnected.perform(get(BASE + "/fork/knight/groups").cookie(SESSION))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        disconnected.perform(post(BASE + "/fork/" + FAMILY + "/1500-1700/attempts").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());
        assertThat(families.calls).hasValue(0);

        families.failure = new IllegalStateException("storage");
        mockMvc(connected()).perform(post(BASE + "/fork/" + FAMILY + "/1500-1700/attempts")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("training_unavailable"));
    }

    private MockMvc mockMvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new PatternFamilyController(authorizer, families)).build();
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

    private static final class FakeFamilies implements PatternFamilies {

        final List<String> accounts = new ArrayList<>();
        final List<String> keys = new ArrayList<>();
        final List<Band> bands = new ArrayList<>();
        final AtomicInteger calls = new AtomicInteger();
        NextOutcome outcome = NextOutcome.STARTED;
        boolean missing;
        RuntimeException failure;

        @Override
        public List<FamilyList> families() {
            return List.of(families("fork").orElseThrow(), families("smotheredMate").orElseThrow());
        }

        @Override
        public Optional<FamilyList> families(String motif) {
            act("-");
            if (missing) {
                return Optional.empty();
            }
            return Optional.of(new FamilyList(motif, List.of(new FamilySummary(FAMILY, 1_814,
                    List.of(new BandSize(FROM_1500, 892), new BandSize(FROM_1900, 922))))));
        }

        @Override
        public Optional<Family> family(String accountId, String motif, String familyKey) {
            act(accountId);
            if (missing) {
                return Optional.empty();
            }
            return Optional.of(new Family(motif, familyKey, List.of(
                    new PackageEntry(FROM_1500, 892, new Progress(12, 1588)),
                    new PackageEntry(FROM_1900, 922, null)), 9, 120));
        }

        @Override
        public Optional<Groups> groups(String motif, String familyKey) {
            act("-");
            List<BandSize> packages = List.of(new BandSize(FROM_1500, 892));
            return missing ? Optional.empty() : Optional.of(new Groups(motif, familyKey,
                    List.of(new FamilySummary("n-kq", 892, packages)),
                    List.of(new FamilySummary(FAMILY, 892, packages))));
        }

        @Override
        public Next next(String accountId, String motif, String familyKey, Band band) {
            act(accountId);
            keys.add(familyKey);
            bands.add(band);
            if (outcome != NextOutcome.STARTED) {
                return new Next(outcome, null, null);
            }
            return new Next(NextOutcome.STARTED,
                    new PuzzleTraining.Attempt(7, 11, "4p7AO", FEN, "b1f5", 1588, 2, 30_000, null),
                    new Progress(13, 1588));
        }

        @Override
        public boolean restart(String accountId, String motif, String familyKey, Band band) {
            act(accountId);
            bands.add(band);
            return !missing;
        }

        private void act(String accountId) {
            calls.incrementAndGet();
            if (!accountId.equals("-")) {
                accounts.add(accountId);
            }
            if (failure != null) {
                throw failure;
            }
        }
    }
}
