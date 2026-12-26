package com.chesstweek.puzzles.web;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PuzzleCorpusControllerTest {

    private static final jakarta.servlet.http.Cookie SESSION =
            new jakarta.servlet.http.Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String ORIGIN = "http://127.0.0.1:8080";

    private static final PuzzleLibraryFilter FILTER = new PuzzleLibraryFilter(1400, 1800, 90, 80, 200);
    private static final String FILTER_JSON = """
            {"lowRating": 1400, "highRating": 1800, "maxDeviation": 90, "minPopularity": 80, "minPlays": 200}""";
    private static final String PREVIEW = "/api/admin/puzzle-corpus/preview"
            + "?lowRating=1400&highRating=1800&maxDeviation=90&minPopularity=80&minPlays=200";

    private final FakeCorpus corpus = new FakeCorpus();
    private final FakeLevel level = new FakeLevel();

    @Test
    void reportsStoredSnapshotProgressAndIssuesForTheConnectedOwner() throws Exception {
        mockMvc(connected())
                .perform(get("/api/admin/puzzle-corpus").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.zstdAvailable").doesNotExist())
                .andExpect(jsonPath("$.stored.snapshotDate").value("2026-11-01"))
                .andExpect(jsonPath("$.stored.recordCount").value(6_193_530))
                .andExpect(jsonPath("$.lastCheck.updateAvailable").value(false))
                .andExpect(jsonPath("$.latestImport.phase").value("importing"))
                .andExpect(jsonPath("$.latestImport.processedRecords").value(25_000))
                .andExpect(jsonPath("$.issues[0].kind").value("conflict"))
                .andExpect(jsonPath("$.issues[0].reason").value("immutable_conflict"))
                .andExpect(jsonPath("$.storage.reclaimableBytes").value(2_500_000_000L))
                .andExpect(jsonPath("$.storage.compactFreeBytes").value(1_000_000_000L))
                .andExpect(jsonPath("$.filter.lowRating").value(1400))
                .andExpect(jsonPath("$.filter.minPlays").value(200))
                .andExpect(jsonPath("$.fileKept").value(true))
                .andExpect(jsonPath("$.latestImport.filteredRecords").value(5))
                .andExpect(jsonPath("$.compaction.phase").value("compacted"))
                .andExpect(jsonPath("$.compaction.bytesAfter").value(500_000_000L));
        assertThat(corpus.checks).hasValue(0);
        assertThat(corpus.starts).hasValue(0);
    }

    @Test
    void checksForAnUpdateWithoutStartingADownload() throws Exception {
        mockMvc(connected())
                .perform(post("/api/admin/puzzle-corpus/update-checks")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
        assertThat(corpus.checks).hasValue(1);
        assertThat(corpus.starts).hasValue(0);

        corpus.checkFails = true;
        mockMvc(connected())
                .perform(post("/api/admin/puzzle-corpus/update-checks")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("puzzle_corpus_unavailable"));
        corpus.checkFails = false;

        corpus.checkOutcome = PuzzleCorpus.UpdateCheckOutcome.UNAVAILABLE;
        mockMvc(connected())
                .perform(post("/api/admin/puzzle-corpus/update-checks")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("update_check_failed"));
    }

    @Test
    void mapsEveryRefusedStartToASafeCode() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        for (var expected : List.of(
                new Object[] {PuzzleCorpus.StartResult.ALREADY_RUNNING, "import_running"},
                new Object[] {PuzzleCorpus.StartResult.COMPACTING, "compaction_running"},
                new Object[] {PuzzleCorpus.StartResult.FILTER_NEEDED, "filter_needed"},
                new Object[] {PuzzleCorpus.StartResult.NO_UPDATE_AVAILABLE, "no_update_available"},
                new Object[] {PuzzleCorpus.StartResult.INSUFFICIENT_DISK, "insufficient_disk"})) {
            corpus.startResult = (PuzzleCorpus.StartResult) expected[0];
            mockMvc.perform(post("/api/admin/puzzle-corpus/imports")
                            .cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value(expected[1]));
        }
        corpus.startResult = PuzzleCorpus.StartResult.RESUMED;
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latestImport.phase").value("importing"));

        corpus.cancelled = false;
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports/cancel")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("no_active_import"));
        corpus.cancelled = true;
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports/cancel")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
    }

    @Test
    void startsAnImportWithTheChosenFilterOrWithTheSavedOne() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(FILTER_JSON))
                .andExpect(status().isOk());
        assertThat(corpus.started).isEqualTo(FILTER);
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
        assertThat(corpus.started).isNull();
    }

    @Test
    void previewsAFilterForTheOwnerOnly() throws Exception {
        mockMvc(connected()).perform(get(PREVIEW).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.puzzles").value(612_000))
                .andExpect(jsonPath("$.removedPuzzles").value(5_500_000))
                .andExpect(jsonPath("$.keptForHistory").value(412))
                .andExpect(jsonPath("$.placesReset").value(3));
        assertThat(corpus.previewed).isEqualTo(FILTER);

        corpus.previewed = null;
        mockMvc(sealed -> LichessSessionAuthorization.disconnected(true)).perform(get(PREVIEW))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        assertThat(corpus.previewed).isNull();
    }

    @Test
    void refusesFiltersThatAreIncompleteOrOutOfBounds() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        for (String body : List.of(
                "{}",
                FILTER_JSON.replace("1800", "null"),
                FILTER_JSON.replace("1400", "1425"),
                FILTER_JSON.replace("1400", "1800"),
                FILTER_JSON.replace("1800", "4100"),
                FILTER_JSON.replace("90", "501"),
                FILTER_JSON.replace("80,", "101,"),
                FILTER_JSON.replace("200", "-1"))) {
            mockMvc.perform(post("/api/admin/puzzle-corpus/imports").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_request"));
        }
        mockMvc.perform(get(PREVIEW.replace("1400", "1425")).cookie(SESSION)).andExpect(status().isBadRequest());
        mockMvc.perform(get(PREVIEW.replace("1400", "low")).cookie(SESSION)).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/admin/puzzle-corpus/preview").cookie(SESSION)).andExpect(status().isBadRequest());
        assertThat(corpus.starts).hasValue(0);
        assertThat(corpus.previewed).isNull();
    }

    @Test
    void startsCompactingAndMapsEveryRefusalToASafeCode() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        mockMvc.perform(post("/api/admin/puzzle-corpus/compactions")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.compaction.bytesBefore").value(3_000_000_000L));
        for (var expected : List.of(
                new Object[] {PuzzleCorpus.CompactResult.ALREADY_RUNNING, "compaction_running"},
                new Object[] {PuzzleCorpus.CompactResult.IMPORT_RUNNING, "import_running"},
                new Object[] {PuzzleCorpus.CompactResult.INSUFFICIENT_DISK, "insufficient_disk"})) {
            corpus.compactResult = (PuzzleCorpus.CompactResult) expected[0];
            mockMvc.perform(post("/api/admin/puzzle-corpus/compactions")
                            .cookie(SESSION).header("Origin", ORIGIN))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value(expected[1]));
        }
        assertThat(corpus.compactions).hasValue(4);
    }

    @Test
    void refusesCrossOriginChangesBeforeAuthorizingOrActing() throws Exception {
        var authorizations = new AtomicInteger();
        MockMvc mockMvc = mockMvc(sealed -> {
            authorizations.incrementAndGet();
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        });
        for (String path : List.of("/update-checks", "/imports", "/imports/cancel", "/compactions")) {
            mockMvc.perform(post("/api/admin/puzzle-corpus" + path)
                            .cookie(SESSION).header("Origin", "https://example.com"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/admin/puzzle-corpus" + path).cookie(SESSION))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/admin/puzzle-corpus" + path)
                            .cookie(SESSION).header("Origin", ORIGIN)
                            .header("Sec-Fetch-Site", "cross-site"))
                    .andExpect(status().isForbidden());
        }
        assertThat(authorizations).hasValue(0);
        assertThat(corpus.checks).hasValue(0);
        assertThat(corpus.starts).hasValue(0);
        assertThat(corpus.cancels).hasValue(0);
        assertThat(corpus.compactions).hasValue(0);
    }

    @Test
    void deniesDisconnectedAndUnavailableSessionsBeforeActing() throws Exception {
        MockMvc disconnected = mockMvc(sealed -> LichessSessionAuthorization.disconnected(true));
        disconnected.perform(get("/api/admin/puzzle-corpus"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        disconnected.perform(post("/api/admin/puzzle-corpus/imports")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        disconnected.perform(post("/api/admin/puzzle-corpus/compactions")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        assertThat(corpus.compactions).hasValue(0);
        mockMvc(sealed -> LichessSessionAuthorization.unavailable())
                .perform(post("/api/admin/puzzle-corpus/update-checks")
                        .cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));

        assertThat(corpus.statusReads).hasValue(0);
        assertThat(corpus.checks).hasValue(0);
        assertThat(corpus.starts).hasValue(0);
    }

    private MockMvc mockMvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new PuzzleCorpusController(authorizer, corpus, level)).build();
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    }

    @Test
    void readsTheRatingFromTheLichessSessionAndReportsTheLevel() throws Exception {
        mockMvc(rated("owner-id", 1690)).perform(post(LEVEL + "/checks").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.automatic").value(true))
                .andExpect(jsonPath("$.level.waiting").value(false))
                .andExpect(jsonPath("$.level.rating").value(1690))
                .andExpect(jsonPath("$.level.source").value("lichess"))
                .andExpect(jsonPath("$.level.lichess.best").value(1690))
                .andExpect(jsonPath("$.level.low").value(1400))
                .andExpect(jsonPath("$.level.high").value(1700));
        assertThat(level.read).isEqualTo(1690);
        assertThat(level.prepared).isEqualTo(1);
    }

    @Test
    void theLocalAccountAlonePreparesTheLibraryAtTheDefaultRating() throws Exception {
        mockMvc(localWith(LichessSessionAuthorization.disconnected(false)))
                .perform(post(LEVEL + "/checks").header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.rating").value(1500))
                .andExpect(jsonPath("$.level.source").value("default"));
        assertThat(level.read).isNull();
        assertThat(level.prepared).isEqualTo(1);
    }

    @Test
    void waitsForLichessBeforeChoosingTheLibraryOfAConnectedOwner() throws Exception {
        mockMvc(localWith(LichessSessionAuthorization.unavailable()))
                .perform(post(LEVEL + "/checks").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));
        assertThat(level.prepared).isZero();
    }

    @Test
    void setsAndResetsTheOwnersRating() throws Exception {
        MockMvc mockMvc = mockMvc(sealed -> LichessSessionAuthorization.local("owner-id"));
        mockMvc.perform(change("/rating", "{\"rating\": 1800}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.rating").value(1800))
                .andExpect(jsonPath("$.level.source").value("owner"));
        mockMvc.perform(change("/reset", "{\"to\": \"default\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.source").value("default"));
        assertThat(level.reset).isEqualTo(PuzzleLevel.Source.DEFAULT);
    }

    @Test
    void refusesARatingOrResetThatIsNotAChoice() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        for (String body : List.of("{}", "{\"rating\": 399}", "{\"rating\": \"high\"}")) {
            mockMvc.perform(change("/rating", body)).andExpect(status().isBadRequest());
        }
        for (String body : List.of("{}", "{\"to\": \"owner\"}", "{\"to\": \"lichess\"}")) {
            mockMvc.perform(change("/reset", body)).andExpect(status().isBadRequest());
        }
        assertThat(level.chosen).isNull();
        assertThat(level.reset).isNull();
    }

    @Test
    void setsAndForgetsARatingForOneFeature() throws Exception {
        MockMvc mockMvc = mockMvc(sealed -> LichessSessionAuthorization.local("owner-id"));
        mockMvc.perform(change("/features/tactic_patterns", "{\"rating\": 1350}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.features[0].feature").value("tactic_patterns"))
                .andExpect(jsonPath("$.level.features[0].rating").value(1350))
                .andExpect(jsonPath("$.level.features[0].low").value(1250))
                .andExpect(jsonPath("$.level.features[0].high").value(1550))
                .andExpect(jsonPath("$.level.features[0].waiting").value(true));
        assertThat(level.changedFeature).isEqualTo(PuzzleFeature.TACTIC_PATTERNS);
        mockMvc.perform(change("/features/tactic_patterns", "{\"rating\": null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.features[0].rating").isEmpty());

        level.changedFeature = null;
        mockMvc.perform(change("/features/unknown", "{\"rating\": 1350}")).andExpect(status().isBadRequest());
        mockMvc.perform(change("/features/puzzles", "{\"rating\": 399}")).andExpect(status().isBadRequest());
        assertThat(level.changedFeature).isNull();
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder change(
            String path, String body) {
        return post(LEVEL + path).cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    @Test
    void countsAndRemovesThePuzzlesNoFeatureUsesForTheOwnerOnly() throws Exception {
        String unused = "/api/admin/puzzle-corpus/unused";
        MockMvc owner = mockMvc(sealed -> LichessSessionAuthorization.local("owner-id"));
        owner.perform(get(unused).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.puzzles").value(390_000))
                .andExpect(jsonPath("$.bytes").value(171_600_000));
        owner.perform(post(unused + "/removals").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.unused[0].low").value(1000))
                .andExpect(jsonPath("$.level.unused[0].high").value(1250));
        corpus.startResult = PuzzleCorpus.StartResult.COMPACTING;
        owner.perform(post(unused + "/removals").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isConflict());
        assertThat(level.removals).isEqualTo(2);

        owner.perform(post(unused + "/removals").cookie(SESSION).header("Origin", "https://evil.example"))
                .andExpect(status().isForbidden());
        MockMvc stranger = mockMvc(sealed -> LichessSessionAuthorization.disconnected(true));
        stranger.perform(post(unused + "/removals").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());
        stranger.perform(get(unused).cookie(SESSION)).andExpect(status().isUnauthorized());
        assertThat(level.removals).isEqualTo(2);
        assertThat(level.unusedCounts).isEqualTo(1);
    }

    @Test
    void aMissingRatingAndAnotherLichessAccountsRatingAreNotUsed() throws Exception {
        mockMvc(rated("owner-id", null)).perform(post(LEVEL + "/checks").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.level.lichess").isEmpty());
        mockMvc(rated("someone-else", 2400)).perform(post(LEVEL + "/checks").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk());
        assertThat(level.read).isNull();
    }

    @Test
    void refusesLevelChangesFromAnotherOriginOrWithoutTheSession() throws Exception {
        for (String path : List.of("/checks", "/rating", "/reset", "/features/puzzles")) {
            String body = "{\"rating\": 1800, \"to\": \"default\"}";
            mockMvc(connected()).perform(post(LEVEL + path).cookie(SESSION).header("Origin", "https://evil.example")
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isForbidden());
            mockMvc(sealed -> LichessSessionAuthorization.disconnected(true))
                    .perform(post(LEVEL + path).cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error").value("not_connected"));
        }
        assertThat(level.read).isNull();
        assertThat(level.prepared).isZero();
        assertThat(level.changedFeature).isNull();
        assertThat(level.chosen).isNull();
        assertThat(level.reset).isNull();
    }

    @Test
    void passesOnWhetherTheOwnerChoseTheLevel() throws Exception {
        MockMvc mockMvc = mockMvc(connected());
        String automatic = FILTER_JSON.replace("}", ", \"automatic\": true}");
        level.automatic = false;
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(automatic))
                .andExpect(status().isOk());
        assertThat(level.automatic).isTrue();
        mockMvc.perform(post("/api/admin/puzzle-corpus/imports").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(FILTER_JSON))
                .andExpect(status().isOk());
        assertThat(level.automatic).isFalse();
    }

    private static final String LEVEL = "/api/admin/puzzle-corpus/level";

    /** The owner's profile, connected to Lichess as {@code accountId} with this puzzle rating. */
    private static LichessSessionAuthorizer rated(String accountId, Integer rating) {
        return localWith(LichessSessionAuthorization.connected(accountId, "ChessOwner", "liu_token")
                .withPuzzleRating(rating));
    }

    /** The owner's profile, which answers for Lichess itself with {@code lichess}. */
    private static LichessSessionAuthorizer localWith(LichessSessionAuthorization lichess) {
        return new LichessSessionAuthorizer() {
            @Override
            public LichessSessionAuthorization authorize(String sealedSession) {
                return LichessSessionAuthorization.local("owner-id");
            }

            @Override
            public LichessSessionAuthorization authorizeConnected(String sealedSession) {
                return lichess;
            }
        };
    }

    /** Hands a chosen filter to the corpus, as the real level does. */
    private final class FakeLevel implements PuzzleLevel {
        private Integer read;
        private Integer chosen;
        private PuzzleFeature changedFeature;
        private Integer featureRating;
        private Source reset;
        private int prepared;
        private int unusedCounts;
        private int removals;
        private boolean automatic = true;

        @Override
        public State state() {
            Rating lichess = read == null ? null : new Rating(read, read, Instant.parse("2026-12-26T10:00:00Z"));
            if (chosen != null) {
                return new State(automatic, chosen, Source.OWNER, lichess, false);
            }
            return lichess == null ? new State(automatic, DEFAULT_RATING, Source.DEFAULT, null, false)
                    : new State(automatic, read, Source.LICHESS, lichess, false);
        }

        @Override
        public State prepare() {
            prepared++;
            return state();
        }

        @Override
        public State ratingRead(int rating) {
            read = rating;
            return state();
        }

        @Override
        public State chooseRating(int rating) {
            if (rating < LOWEST_CHOICE) {
                throw new IllegalArgumentException("Too low");
            }
            chosen = rating;
            return state();
        }

        @Override
        public State reset(Source source) {
            if (source == Source.LICHESS && read == null) {
                throw new IllegalArgumentException("No rating");
            }
            reset = source;
            chosen = null;
            return state();
        }

        @Override
        public List<FeatureRating> features() {
            return List.of(new FeatureRating(
                    PuzzleFeature.TACTIC_PATTERNS, featureRating, new PuzzleLibraryFilter.Range(1250, 1550), true));
        }

        @Override
        public void chooseFeatureRating(PuzzleFeature feature, Integer rating) {
            if (rating != null && rating < LOWEST_CHOICE) {
                throw new IllegalArgumentException("Too low");
            }
            changedFeature = feature;
            featureRating = rating;
        }

        @Override
        public List<PuzzleLibraryFilter.Range> unused() {
            return List.of(new PuzzleLibraryFilter.Range(1000, 1250));
        }

        @Override
        public UnusedPuzzles countUnused() {
            unusedCounts++;
            return new UnusedPuzzles(390_000, 171_600_000);
        }

        @Override
        public PuzzleCorpus.StartResult removeUnused() {
            removals++;
            return corpus.startResult;
        }

        @Override
        public PuzzleLibraryFilter withFeatures(PuzzleLibraryFilter filter) {
            return filter;
        }

        @Override
        public PuzzleCorpus.StartResult choose(boolean automatic, PuzzleLibraryFilter filter) {
            this.automatic = automatic;
            return corpus.startImport(filter);
        }
    }

    private static final class FakeCorpus implements PuzzleCorpus {
        private final AtomicInteger statusReads = new AtomicInteger();
        private final AtomicInteger checks = new AtomicInteger();
        private final AtomicInteger starts = new AtomicInteger();
        private final AtomicInteger cancels = new AtomicInteger();
        private UpdateCheckOutcome checkOutcome = UpdateCheckOutcome.CHECKED;
        private StartResult startResult = StartResult.STARTED;
        private final AtomicInteger compactions = new AtomicInteger();
        private CompactResult compactResult = CompactResult.STARTED;
        private PuzzleLibraryFilter started;
        private PuzzleLibraryFilter previewed;
        private boolean cancelled = true;
        private boolean checkFails;

        @Override
        public boolean installStarter() {
            throw new AssertionError("Only the level stores the starter pack");
        }

        @Override
        public void switchTo(PuzzleLibraryFilter filter) {
            throw new AssertionError("Only the level switches the ratings");
        }

        @Override
        public StartResult startRemoval(PuzzleLibraryFilter filter) {
            throw new AssertionError("Only the level removes Puzzles");
        }

        @Override
        public Status status() {
            statusReads.incrementAndGet();
            Instant at = Instant.parse("2026-11-19T10:00:00Z");
            return new Status(
                    new Storage(3_000_000_000L, 60_000_000_000L, 6_442_450_944L,
                            2_500_000_000L, 1_000_000_000L),
                    new StoredSnapshot(1, LocalDate.parse("2026-11-01"),
                            "https://database.lichess.org/lichess_db_puzzle.csv.zst",
                            "a".repeat(64), "puzzle-corpus-v1", 6_193_530, at),
                    new UpdateCheck(at, LocalDate.parse("2026-11-01"), 309_751_173, false),
                    new ImportProgress(2, Phase.IMPORTING, null, LocalDate.parse("2026-12-01"),
                            309_751_173, 309_751_173, 1_000_000, 25_000, 10, 20, 24_960, 9, 1, 5, 0, 0,
                            false, at, at, null),
                    List.of(new Issue(12, IssueKind.CONFLICT, "xrHJJ", "immutable_conflict")),
                    new Compaction(CompactionPhase.COMPACTED, 3_000_000_000L, 500_000_000L, at),
                    FILTER, true);
        }

        @Override
        public Preview preview(PuzzleLibraryFilter filter) {
            previewed = filter;
            return new Preview(612_000L, 290_000_000L, 5_500_000, 412, 3);
        }

        @Override
        public CompactResult compactDatabase() {
            compactions.incrementAndGet();
            return compactResult;
        }

        @Override
        public UpdateCheckResult checkForUpdate() {
            checks.incrementAndGet();
            if (checkFails) {
                throw new org.springframework.dao.DataAccessResourceFailureException("unavailable");
            }
            return new UpdateCheckResult(checkOutcome, null);
        }

        @Override
        public StartResult startImport(PuzzleLibraryFilter filter) {
            starts.incrementAndGet();
            started = filter;
            return startResult;
        }

        @Override
        public boolean cancelImport() {
            cancels.incrementAndGet();
            return cancelled;
        }
    }
}
