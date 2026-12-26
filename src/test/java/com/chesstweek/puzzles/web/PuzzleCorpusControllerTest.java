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
        return MockMvcBuilders.standaloneSetup(new PuzzleCorpusController(authorizer, corpus)).build();
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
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
