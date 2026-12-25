package com.chesstweek.games.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameCatalogWriteResult;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.games.application.GameCatalogStore;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.puzzles.api.OwnPuzzleTraining;
import com.chesstweek.puzzles.api.OwnPuzzles;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Deleting, listing and restoring games over the real database. */
class GameDeletionControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String OWNER = "owner-id";
    private static final String GAME = "/api/games/lichess/game0001";
    private static final Instant ENDED = Instant.parse("2026-11-13T10:05:00Z");
    private static final String FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

    @TempDir
    Path directory;

    @Test
    void deletesAGameWithItsAnalysisStarAndPuzzlesAndRestoresOnlyTheGame() throws Exception {
        try (var application = start()) {
            store(application, OWNER, "game0001", "game0002");
            var jdbc = application.getBean(JdbcTemplate.class);
            analyze(jdbc, "game0001");
            application.getBean(GameShortlists.class).star(OWNER, GameRef.lichess("game0001"));
            application.getBean(OwnPuzzles.class).create(OWNER, List.of(puzzle("game0001"), puzzle("game0002")));
            solveEveryPuzzleAndStartASession(application);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));

            owner.perform(write(delete(GAME))).andExpect(status().isNoContent());

            assertThat(jdbc.queryForList("SELECT game_id FROM game_review_game", String.class))
                    .containsExactly("game0002");
            for (String table : List.of("game_review_analysis_version", "game_review_analysis_move",
                    "game_review_favorite")) {
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class)).as(table).isZero();
            }
            assertThat(jdbc.queryForList("SELECT game_id FROM training_own_puzzle", String.class))
                    .containsExactly("game0002");
            for (String table : List.of("attempt", "performance", "session_item")) {
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_own_puzzle_" + table, Integer.class))
                        .as(table).isOne();
            }
            owner.perform(get("/api/deleted-games").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.total").value(1))
                    .andExpect(jsonPath("$.games[0].source").value("lichess"))
                    .andExpect(jsonPath("$.games[0].id").value("game0001"))
                    .andExpect(jsonPath("$.games[0].result").value("win"))
                    .andExpect(jsonPath("$.games[0].ownerColor").value("white"))
                    .andExpect(jsonPath("$.games[0].opponentName").value("Rival"));

            owner.perform(write(post("/api/deleted-games/lichess/game0001/restore"))).andExpect(status().isNoContent());

            assertThat(jdbc.queryForObject("SELECT moves_san FROM game_review_game WHERE game_id = 'game0001'",
                    String.class)).isEqualTo("e4 e5");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM game_review_analysis_version", Integer.class)).isZero();
            owner.perform(get("/api/deleted-games").cookie(SESSION)).andExpect(jsonPath("$.total").value(0));
            owner.perform(write(post("/api/deleted-games/lichess/game0001/restore"))).andExpect(status().isNotFound());
        }
    }

    @Test
    void aRetrievalSkipsADeletedGameAndStillStartsAfterIt() throws Exception {
        try (var application = start()) {
            store(application, OWNER, "game0001");
            mvc(application, sealed -> connected(OWNER)).perform(write(delete(GAME)))
                    .andExpect(status().isNoContent());

            assertThat(store(application, OWNER, "game0001", "game0002"))
                    .isEqualTo(new GameCatalogWriteResult(1, 0, 0));

            var catalog = application.getBean(GameCatalogStore.class);
            assertThat(application.getBean(JdbcTemplate.class)
                    .queryForList("SELECT game_id FROM game_review_game", String.class)).containsExactly("game0002");
            // Another account keeps its own copy of the same game.
            assertThat(store(application, "other-id", "game0001").created()).isOne();
            application.getBean(GameDeletion.class).delete(OWNER, GameRef.lichess("game0002"));
            assertThat(catalog.latestEndedAt(OWNER, GameRef.Source.LICHESS)).contains(ENDED);
        }
    }

    @Test
    void refusesAGameThatIsBeingAnalyzed() throws Exception {
        try (var application = start()) {
            store(application, OWNER, "game0001");
            MockMvc busy = MockMvcBuilders.standaloneSetup(new GameDeletionController(
                    sealed -> connected(OWNER), new GameDeletion() {
                        @Override
                        public DeleteOutcome delete(String accountId, GameRef game) {
                            return DeleteOutcome.ANALYSIS_RUNNING;
                        }

                        @Override
                        public DeletedPage deleted(String accountId, int offset, int limit) {
                            return new DeletedPage(0, List.of());
                        }

                        @Override
                        public boolean isDeleted(String accountId, GameRef game) {
                            return false;
                        }

                        @Override
                        public boolean restore(String accountId, GameRef game) {
                            return false;
                        }
                    })).build();

            busy.perform(write(delete(GAME)))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("analysis_busy"));
        }
    }

    @Test
    void refusesOtherAccountsMalformedForeignAndDisconnectedRequests() throws Exception {
        try (var application = start()) {
            store(application, OWNER, "game0001");
            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(write(delete(GAME)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("game_not_found"));

            MockMvc owner = mvc(application, sealed -> connected(OWNER));
            owner.perform(write(delete("/api/games/elsewhere/game0001"))).andExpect(status().isBadRequest());
            owner.perform(write(delete("/api/games/chesscom/abc"))).andExpect(status().isBadRequest());
            owner.perform(delete(GAME).cookie(SESSION)).andExpect(status().isForbidden());
            owner.perform(delete(GAME).cookie(SESSION).header("Origin", "https://evil.example"))
                    .andExpect(status().isForbidden());
            owner.perform(post("/api/deleted-games/lichess/game0001/restore").cookie(SESSION)
                    .header("Origin", "https://evil.example")).andExpect(status().isForbidden());
            for (String query : List.of("offset=-1", "limit=0", "limit=51")) {
                owner.perform(get("/api/deleted-games?" + query).cookie(SESSION)).andExpect(status().isBadRequest());
            }

            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            disconnected.perform(write(delete(GAME))).andExpect(status().isUnauthorized());
            disconnected.perform(get("/api/deleted-games")).andExpect(status().isUnauthorized());
            disconnected.perform(write(post("/api/deleted-games/lichess/game0001/restore")))
                    .andExpect(status().isUnauthorized());

            assertThat(application.getBean(JdbcTemplate.class)
                    .queryForObject("SELECT COUNT(*) FROM game_review_game", Integer.class)).isOne();

            owner.perform(write(delete(GAME))).andExpect(status().isNoContent());
            other.perform(get("/api/deleted-games").cookie(SESSION)).andExpect(jsonPath("$.total").value(0));
            other.perform(write(post("/api/deleted-games/lichess/game0001/restore"))).andExpect(status().isNotFound());
        }
    }

    private static void solveEveryPuzzleAndStartASession(ConfigurableApplicationContext application) {
        var training = application.getBean(OwnPuzzleTraining.class);
        for (Optional<OwnPuzzleTraining.Attempt> attempt = training.startNext(OWNER); attempt.isPresent();
                attempt = training.startNext(OWNER)) {
            training.reveal(OWNER, attempt.get().attemptId());
        }
        TrainingList list = training.listCounts(OWNER).stream()
                .filter(count -> count.puzzles() == 2).findFirst().orElseThrow().list();
        assertThat(training.startSession(OWNER, list)).isPresent();
    }

    private static OwnPuzzles.NewOwnPuzzle puzzle(String gameId) {
        return new OwnPuzzles.NewOwnPuzzle("lichess", gameId, 5, 11, FEN, null, null, List.of("f1b5"), "blunder",
                "opening", null, null, ENDED, List.of(new OwnPuzzles.Tactic("pin", "missed")));
    }

    private static void analyze(JdbcTemplate jdbc, String gameId) {
        jdbc.update("""
                INSERT INTO game_review_engine_profile (
                    id, engine_name, threads, hash_mb, multi_pv, benchmark_positions,
                    benchmark_nodes_per_position, nodes_per_second, quick_target_ms,
                    deep_target_ms, quick_nodes, deep_nodes, created_at_ms
                ) VALUES (1, 'Stockfish 19', 2, 256, 3, 6, 1000000, 1000000, 750, 3000, 750000, 3000000, 0)
                """);
        jdbc.update("""
                INSERT INTO game_review_analysis_version (
                    id, account_id, source, game_id, side, requested_perspective, analyzed_color,
                    profile_id, rules_version, phase_source, middlegame_start, move_count,
                    deep_move_count, inaccuracies, mistakes, blunders, total_loss,
                    started_at_ms, completed_at_ms
                ) VALUES (11, ?, 'lichess', ?, 'owner', 'my_moves', 'white', 1, 1, 'inferred', 20, 0, 0, 0, 0, 0, 0, 1, 2)
                """, OWNER, gameId);
    }

    private static MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new GameDeletionController(
                authorizer, application.getBean(GameDeletion.class))).build();
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request) {
        return request.cookie(SESSION).header("Origin", ORIGIN);
    }

    private static LichessSessionAuthorization connected(String account) {
        return LichessSessionAuthorization.connected(account, "ChessOwner", "liu_private_token_123");
    }

    private static GameCatalogWriteResult store(
            ConfigurableApplicationContext application, String account, String... ids) {
        List<CatalogGame> games = new ArrayList<>();
        for (String id : ids) {
            games.add(new CatalogGame(
                    GameRef.lichess(id),
                    Instant.parse("2026-11-13T10:00:00Z"),
                    ENDED,
                    CatalogGame.Status.RESIGN,
                    CatalogGame.Result.WIN,
                    CatalogGame.Color.WHITE,
                    1500,
                    null,
                    new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                    CatalogGame.Speed.BLITZ,
                    true,
                    CatalogGame.Variant.STANDARD,
                    new CatalogGame.TimeControl(300, 0, null),
                    null,
                    null,
                    "e4 e5",
                    null,
                    List.of(),
                    true));
        }
        return application.getBean(GameCatalogStore.class)
                .save(account, games, Instant.parse("2026-12-01T12:00:00Z"));
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
