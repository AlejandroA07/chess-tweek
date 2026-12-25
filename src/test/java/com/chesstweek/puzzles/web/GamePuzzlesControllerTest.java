package com.chesstweek.puzzles.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.SolvedGames;
import com.chesstweek.games.application.GameCatalogStore;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.puzzles.api.GamePuzzles;
import com.chesstweek.puzzles.api.OwnPuzzleRemoval;
import com.chesstweek.puzzles.api.OwnPuzzleTraining;
import com.chesstweek.puzzles.api.OwnPuzzles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A game's puzzles and Test mode over the real database. */
class GamePuzzlesControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String OWNER = "owner-id";
    private static final GameRef GAME = GameRef.lichess("game0001");
    private static final String PUZZLES = "/api/training/games/lichess/game0001/puzzles";
    private static final String RUNS = "/api/training/games/lichess/game0001/runs";
    private static final Instant PLAYED = Instant.parse("2026-11-13T10:00:00Z");
    /** Ra8 and Re8 both mate. */
    private static final String BACK_RANK = "6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1";

    @TempDir
    Path directory;

    @Test
    void aRunGoesThroughThePuzzlesInMoveOrderAndSolvingAllOfThemMarksTheGame() throws Exception {
        try (var application = start()) {
            store(application, 41, 5, 23);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));

            owner.perform(write(post(PUZZLES)))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.puzzles[0].ply").value(5))
                    .andExpect(jsonPath("$.puzzles[1].ply").value(23))
                    .andExpect(jsonPath("$.puzzles[2].ply").value(41))
                    .andExpect(jsonPath("$.puzzles[0].list").isEmpty());
            int run = startRun(owner, 3);

            // A wrong try and a hint are allowed, and a puzzle left unfinished is started again.
            int first = next(owner, run, 5, 1);
            assertThat(next(owner, run, 5, 1)).isNotEqualTo(first);
            OwnPuzzleTraining training = application.getBean(OwnPuzzleTraining.class);
            int again = next(owner, run, 5, 1);
            training.move(OWNER, again, "a1a7");
            training.hint(OWNER, again);
            training.move(OWNER, again, "a1a8");
            training.move(OWNER, next(owner, run, 23, 2), "e1e8");
            assertThat(application.getBean(SolvedGames.class).isSolved(OWNER, GAME)).isFalse();
            training.move(OWNER, next(owner, run, 41, 3), "a1a8");

            owner.perform(write(post("/api/training/game-runs/" + run + "/next")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.attempt").isEmpty())
                    .andExpect(jsonPath("$.total").value(3))
                    .andExpect(jsonPath("$.result.solved").value(3))
                    .andExpect(jsonPath("$.result.passed").value(true));
            assertThat(application.getBean(SolvedGames.class).isSolved(OWNER, GAME)).isTrue();
            // Results counted through the Training Lists: the hinted puzzle is in Hard to Solve.
            owner.perform(write(post(PUZZLES)))
                    .andExpect(jsonPath("$.puzzles[0].list").value("hard_to_solve"))
                    .andExpect(jsonPath("$.puzzles[1].list").value("retiring"));

            // The tag stays when the puzzles are deleted.
            application.getBean(OwnPuzzleRemoval.class).removeAll(OWNER);
            assertThat(application.getBean(SolvedGames.class).isSolved(OWNER, GAME)).isTrue();
            owner.perform(write(post("/api/training/game-runs/" + run + "/next"))).andExpect(status().isNotFound());
        }
    }

    @Test
    void aShownSolutionFinishesThePuzzleButNotTheTest() throws Exception {
        try (var application = start()) {
            store(application, 5, 23);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));
            OwnPuzzleTraining training = application.getBean(OwnPuzzleTraining.class);
            int run = startRun(owner, 2);
            training.reveal(OWNER, next(owner, run, 5, 1));
            training.move(OWNER, next(owner, run, 23, 2), "a1a8");

            owner.perform(write(post("/api/training/game-runs/" + run + "/next")))
                    .andExpect(jsonPath("$.result.solved").value(1))
                    .andExpect(jsonPath("$.result.passed").value(false));
            assertThat(application.getBean(SolvedGames.class).isSolved(OWNER, GAME)).isFalse();

            // A second run practices the same puzzles from their lists and can still pass.
            int second = startRun(owner, 2);
            training.move(OWNER, next(owner, second, 5, 1), "a1a8");
            training.move(OWNER, next(owner, second, 23, 2), "a1a8");
            owner.perform(write(post("/api/training/game-runs/" + second + "/next")))
                    .andExpect(jsonPath("$.result.passed").value(true));
            // Only the newest run is kept.
            owner.perform(write(post("/api/training/game-runs/" + run + "/next"))).andExpect(status().isNotFound());
        }
    }

    @Test
    void discardedPuzzlesAreLeftOutEvenDuringARun() throws Exception {
        try (var application = start()) {
            store(application, 5, 23);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));
            OwnPuzzleTraining training = application.getBean(OwnPuzzleTraining.class);
            int run = startRun(owner, 2);
            training.newPuzzles(OWNER, 0, 50).puzzles().stream()
                    .filter(puzzle -> puzzle.sourceGame().ply() == 5)
                    .forEach(puzzle -> training.discard(OWNER, puzzle.id()));

            next(owner, run, 23, 1);

            training.newPuzzles(OWNER, 0, 50).puzzles().forEach(puzzle -> training.discard(OWNER, puzzle.id()));
            owner.perform(write(post("/api/training/game-runs/" + run + "/next"))).andExpect(status().isNotFound());
            owner.perform(write(post(RUNS)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("no_puzzle_available"));
            owner.perform(write(post(PUZZLES))).andExpect(jsonPath("$.puzzles").isEmpty());
        }
    }

    @Test
    void aMasteredPuzzleIsPracticedWithoutLeavingItsList() throws Exception {
        try (var application = start()) {
            store(application, 5);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));
            OwnPuzzleTraining training = application.getBean(OwnPuzzleTraining.class);
            training.move(OWNER, next(owner, startRun(owner, 1), 5, 1), "a1a8");
            application.getBean(JdbcTemplate.class)
                    .update("UPDATE training_own_puzzle_performance SET list = 'mastered', successes = 5");

            training.reveal(OWNER, next(owner, startRun(owner, 1), 5, 1));

            owner.perform(write(post(PUZZLES))).andExpect(jsonPath("$.puzzles[0].list").value("mastered"));
        }
    }

    @Test
    void refusesOtherAccountsForeignMalformedAndDisconnectedRequests() throws Exception {
        try (var application = start()) {
            store(application, 5);
            MockMvc owner = mvc(application, sealed -> connected(OWNER));
            int run = startRun(owner, 1);
            String next = "/api/training/game-runs/" + run + "/next";

            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(write(post(PUZZLES))).andExpect(jsonPath("$.puzzles").isEmpty());
            other.perform(write(post(RUNS))).andExpect(status().isNotFound());
            other.perform(write(post(next)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("session_not_found"));

            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            for (String path : List.of(PUZZLES, RUNS, next)) {
                owner.perform(post(path).cookie(SESSION)).andExpect(status().isForbidden());
                owner.perform(post(path).cookie(SESSION).header("Origin", "https://evil.example"))
                        .andExpect(status().isForbidden());
                disconnected.perform(write(post(path))).andExpect(status().isUnauthorized());
            }
            owner.perform(write(post("/api/training/games/elsewhere/game0001/runs"))).andExpect(status().isBadRequest());
            owner.perform(write(post("/api/training/games/chesscom/abc/puzzles"))).andExpect(status().isBadRequest());
            owner.perform(write(post("/api/training/game-runs/0/next"))).andExpect(status().isBadRequest());
            assertThat(application.getBean(JdbcTemplate.class).queryForObject(
                    "SELECT COUNT(*) FROM training_own_puzzle_attempt", Integer.class)).isZero();
        }
    }

    private static int startRun(MockMvc mvc, int total) throws Exception {
        String body = mvc.perform(write(post(RUNS)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(total))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.runId");
    }

    /** Takes the run's next puzzle, which must be the one at {@code ply}, and returns its attempt. */
    private static int next(MockMvc mvc, int run, int ply, int position) throws Exception {
        String body = mvc.perform(write(post("/api/training/game-runs/" + run + "/next")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attempt.puzzle.sourceGame.ply").value(ply))
                .andExpect(jsonPath("$.position").value(position))
                .andExpect(jsonPath("$.result").isEmpty())
                .andExpect(content().string(not(containsString("a1a8"))))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.attempt.attemptId");
    }

    private static MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new GamePuzzlesController(
                authorizer, application.getBean(GamePuzzles.class))).build();
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request) {
        return request.cookie(SESSION).header("Origin", ORIGIN).contentType(MediaType.APPLICATION_JSON);
    }

    private static LichessSessionAuthorization connected(String account) {
        return LichessSessionAuthorization.connected(account, "ChessOwner", "liu_private_token_123");
    }

    /** Stores the game with one back-rank mate puzzle at each ply. */
    private static void store(ConfigurableApplicationContext application, int... plies) {
        application.getBean(GameCatalogStore.class).save(OWNER, List.of(new CatalogGame(
                GAME, PLAYED, PLAYED.plusSeconds(300), CatalogGame.Status.RESIGN, CatalogGame.Result.WIN,
                CatalogGame.Color.WHITE, 1500, null,
                new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                CatalogGame.Speed.BLITZ, true, CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(300, 0, null), null, null, "e4 e5", null, List.of(), true)),
                PLAYED);
        for (int ply : plies) {
            application.getBean(OwnPuzzles.class).create(OWNER, List.of(new OwnPuzzles.NewOwnPuzzle(
                    "lichess", GAME.id(), ply, 11, BACK_RANK, null, null, List.of("a1a8"), "blunder", "endgame",
                    null, null, PLAYED, List.of())));
        }
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
