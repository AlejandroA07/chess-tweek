package com.chesstweek.practice.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Random;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.EngineBenchmark;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.application.BotGamePlay;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The Play against Stockfish endpoints over the real rules and database, with a scripted engine. */
class BotGameControllerTest {

    private static final String BASE = "/api/training/bot-games";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String CARO_KANN = """
            {"rating":400,"minutes":10,"timed":true,"openings":[{"name":"Caro-Kann Defense"}]}
            """;

    @TempDir
    Path directory;

    private final ScriptedPlayer engine = new ScriptedPlayer();
    private PositionAnalysis.Result judged = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a7a6"), 0, null);
    private int judgements;
    private final PositionAnalysis judge = (position, depth) -> {
        judgements++;
        return judged;
    };
    private EngineProfile profile = new EngineProfile(7, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
            880_000, 3_540_000, Instant.parse("2026-11-14T09:00:00Z"));

    @Test
    void playsTheChosenOpeningThenStockfishUntilTheOwnerResigns() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            application.getBean(Repertoires.class).create("owner-id", new Repertoires.Title("London System", "for blitz", ""),
                    Repertoires.Color.WHITE, List.of(), List.of("d2d4", "d7d5", "c1f4"));
            owner.perform(get(BASE).cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.game").isEmpty())
                    .andExpect(jsonPath("$.ratings").isEmpty())
                    .andExpect(jsonPath("$.repertoires[*].name", hasItem("London System (for blitz)")))
                    .andExpect(jsonPath("$.repertoires[*].opening", hasItem("London System")))
                    .andExpect(jsonPath("$.repertoires[*].subname", hasItem("for blitz")))
                    .andExpect(jsonPath("$.choices.maxMinutes").value(180))
                    .andExpect(jsonPath("$.choices.lowestRating").value(400))
                    .andExpect(jsonPath("$.choices.fullStrength").value(3200))
                    .andExpect(jsonPath("$.choices.standardMinutes").value(10));

            long id = id(owner.perform(write(post(BASE), CARO_KANN))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.ownerSide").value("white"))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.timed").value(true))
                    .andExpect(jsonPath("$.openings[0].botSide").value("black"))
                    .andExpect(jsonPath("$.ownerMs").value(600_000))
                    .andExpect(jsonPath("$.clockRunning").value(false))
                    .andReturn());
            owner.perform(write(post(BASE + "/" + id + "/moves/0"), "{\"move\":\"e2e4\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("bot_to_move"));
            owner.perform(write(post(BASE), CARO_KANN))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("bot_game_in_progress"));
            owner.perform(write(post(BASE + "/" + id + "/replies/1"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.moves[1]").value("c7c6"))
                    .andExpect(jsonPath("$.sans[1]").value("c6"))
                    .andExpect(jsonPath("$.namedOpenings[1].ply").value(2))
                    .andExpect(jsonPath("$.namedOpenings[1].name").value("Caro-Kann Defense"))
                    .andExpect(jsonPath("$.clockRunning").value(true));
            assertThat(engine.ratings).isEmpty();

            // 2. h4 is in no Caro-Kann line, so Stockfish plays from here at the chosen rating.
            owner.perform(write(post(BASE + "/" + id + "/moves/2"), "{\"move\":\"h2h4\"}")).andExpect(status().isOk());
            engine.status = EnginePlayer.Status.ENGINE_BUSY;
            owner.perform(write(post(BASE + "/" + id + "/replies/3"), null))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("engine_busy"));
            engine.status = EnginePlayer.Status.READY;
            owner.perform(write(post(BASE + "/" + id + "/replies/3"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.moves[3]").value(engine.move));
            assertThat(engine.ratings).containsExactly(400);
            owner.perform(write(post(BASE + "/" + id + "/replies/3"), null))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("bot_game_stale"));

            owner.perform(write(post(BASE + "/" + id + "/clock"), null))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"));
            owner.perform(write(post(BASE + "/" + id + "/resign"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("finished"))
                    .andExpect(jsonPath("$.ending").value("resignation"))
                    .andExpect(jsonPath("$.result").value("loss"))
                    .andExpect(jsonPath("$.storedGameId").isString());
            owner.perform(get(BASE).cookie(SESSION))
                    .andExpect(jsonPath("$.game.openings[0].name").value("Caro-Kann Defense"))
                    .andExpect(jsonPath("$.ratings[0].rating").value(400))
                    .andExpect(jsonPath("$.ratings[0].losses").value(1))
                    .andExpect(jsonPath("$.ratings[0].bestStreak").value(0))
                    .andExpect(jsonPath("$.ratings[0].beaten").value(false));
        }
    }

    @Test
    void leavingBeforeTheFirstMoveAnswersWithNothing() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            long id = id(owner.perform(write(post(BASE), CARO_KANN)).andReturn());
            owner.perform(write(post(BASE + "/" + id + "/resign"), null)).andExpect(status().isNoContent());
            owner.perform(get(BASE).cookie(SESSION)).andExpect(jsonPath("$.game").isEmpty());
        }
    }

    @Test
    void theOwnerChoosesTheSideWithoutAnOpening() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            for (String side : List.of("black", "white")) {
                owner.perform(write(post(BASE), "{\"rating\":1500,\"minutes\":10,\"side\":\"" + side + "\",\"openings\":[]}"))
                        .andExpect(status().isCreated())
                        .andExpect(jsonPath("$.ownerSide").value(side))
                        // There is no clock unless one is asked for.
                        .andExpect(jsonPath("$.timed").value(false))
                        .andExpect(jsonPath("$.phase").value(side.equals("white") ? "owner_to_move" : "bot_to_move"))
                        .andExpect(jsonPath("$.moves").isEmpty());
            }
        }
    }

    @Test
    void abortsAtOnceUnlessThatWouldSaveAStreakFromALostPosition() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            // Nothing to save: Stockfish is not asked.
            abort(owner, begin(owner), false).andExpect(status().isNoContent());
            assertThat(judgements).isZero();
            application.getBean(JdbcTemplate.class).update("""
                    INSERT INTO training_bot_rating (account_id, rating, wins, streak) VALUES ('owner-id', 400, 2, 2)
                    """);

            // The owner is White: 1.99 pawns behind is not losing yet.
            judged = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a7a6"), -199, null);
            abort(owner, begin(owner), false).andExpect(status().isNoContent());
            owner.perform(get(BASE).cookie(SESSION)).andExpect(jsonPath("$.ratings[0].streak").value(2));

            long id = begin(owner);
            for (var losing : List.of(new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a7a6"), -200, null),
                    new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a7a6"), null, -3))) {
                judged = losing;
                abort(owner, id, false).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_losing"));
            }
            judged = PositionAnalysis.Result.failed(PositionAnalysis.Status.ENGINE_BUSY);
            abort(owner, id, false).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.error").value("engine_busy"));
            owner.perform(get(BASE).cookie(SESSION))
                    .andExpect(jsonPath("$.game.id").value(id))
                    .andExpect(jsonPath("$.ratings[0].streak").value(2));

            // Agreed, it goes through without asking Stockfish, and the streak ends without a loss.
            abort(owner, id, true).andExpect(status().isNoContent());
            owner.perform(get(BASE).cookie(SESSION))
                    .andExpect(jsonPath("$.game").isEmpty())
                    .andExpect(jsonPath("$.ratings[0].streak").value(0))
                    .andExpect(jsonPath("$.ratings[0].losses").value(0));
            assertThat(judgements).isEqualTo(4);
        }
    }

    @Test
    void agreesToADrawUnlessStockfishStandsBetter() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            long id = id(owner.perform(write(post(BASE), CARO_KANN)).andReturn());
            // Nothing to draw before the first move, nor while Stockfish is to move.
            draw(owner, id).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_stale"));
            owner.perform(write(post(BASE + "/" + id + "/moves/0"), "{\"move\":\"e2e4\"}")).andExpect(status().isOk());
            draw(owner, id).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_stale"));
            assertThat(judgements).isZero();
            owner.perform(write(post(BASE + "/" + id + "/replies/1"), null)).andExpect(status().isOk());

            // The owner is White, so a score below zero is Stockfish's.
            for (var better : List.of(new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a2a3"), -51, null),
                    new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a2a3"), null, -3))) {
                judged = better;
                draw(owner, id).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_draw_refused"));
            }
            judged = PositionAnalysis.Result.failed(PositionAnalysis.Status.ENGINE_BUSY);
            draw(owner, id).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.error").value("engine_busy"));
            owner.perform(get(BASE).cookie(SESSION)).andExpect(jsonPath("$.game.phase").value("owner_to_move"));

            judged = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("a2a3"), -50, null);
            draw(owner, id).andExpect(status().isOk())
                    .andExpect(jsonPath("$.ending").value("agreement"))
                    .andExpect(jsonPath("$.result").value("draw"))
                    .andExpect(jsonPath("$.storedGameId").isString());
            owner.perform(get(BASE).cookie(SESSION)).andExpect(jsonPath("$.ratings[0].draws").value(1));
            draw(owner, id).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_stale"));
        }
    }

    private static ResultActions draw(MockMvc owner, long id) throws Exception {
        return owner.perform(write(post(BASE + "/" + id + "/draw"), null));
    }

    @Test
    void takesMovesBackInACasualGameOnly() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            String casual = "{\"rating\":1500,\"minutes\":10,\"side\":\"white\",\"openings\":[],\"casual\":true}";
            for (String body : List.of(casual, CARO_KANN)) {
                long id = id(owner.perform(write(post(BASE), body)).andExpect(status().isCreated())
                        .andExpect(jsonPath("$.casual").value(body.equals(casual))).andReturn());
                owner.perform(write(post(BASE + "/" + id + "/moves/0"), "{\"move\":\"e2e4\"}")).andExpect(status().isOk());
                owner.perform(write(post(BASE + "/" + id + "/replies/1"), null)).andExpect(status().isOk());
                ResultActions taken = owner.perform(write(post(BASE + "/" + id + "/take-backs/2"), null));
                if (body.equals(casual)) {
                    taken.andExpect(status().isOk()).andExpect(jsonPath("$.ply").value(0))
                            .andExpect(jsonPath("$.phase").value("owner_to_move"));
                    owner.perform(write(post(BASE + "/" + id + "/take-backs/2"), null))
                            .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_stale"));
                } else {
                    taken.andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_training_request"));
                }
            }
        }
    }

    @Test
    void hintsTheBestMoveOnTheOwnersTurnOfACasualGameOnly() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            String casual = "{\"rating\":1500,\"minutes\":10,\"side\":\"white\",\"openings\":[],\"casual\":true}";
            long id = id(owner.perform(write(post(BASE), casual)).andReturn());
            judged = new PositionAnalysis.Result(PositionAnalysis.Status.READY, List.of("e2e4", "e7e5"), 30, null);
            hint(owner, id, 0).andExpect(status().isOk()).andExpect(jsonPath("$.move").value("e2e4"));
            judged = PositionAnalysis.Result.failed(PositionAnalysis.Status.ENGINE_BUSY);
            hint(owner, id, 0).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.error").value("engine_busy"));
            assertThat(judgements).isEqualTo(2);

            hint(owner, id, 2).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bot_game_stale"));
            owner.perform(write(post(BASE + "/" + id + "/moves/0"), "{\"move\":\"e2e4\"}")).andExpect(status().isOk());
            hint(owner, id, 1).andExpect(status().isConflict());
            owner.perform(write(post(BASE + "/" + id + "/abort"), "{\"endStreak\":false}")).andExpect(status().isNoContent());

            long rated = id(owner.perform(write(post(BASE), CARO_KANN)).andReturn());
            hint(owner, rated, 0).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
            assertThat(judgements).isEqualTo(2);
        }
    }

    private static ResultActions hint(MockMvc owner, long id, int ply) throws Exception {
        return owner.perform(write(post(BASE + "/" + id + "/hints/" + ply), null));
    }

    /** Sets up a game as White and plays the first move. */
    private static long begin(MockMvc owner) throws Exception {
        long id = id(owner.perform(write(post(BASE), CARO_KANN)).andExpect(status().isCreated()).andReturn());
        owner.perform(write(post(BASE + "/" + id + "/moves/0"), "{\"move\":\"e2e4\"}")).andExpect(status().isOk());
        return id;
    }

    private static ResultActions abort(MockMvc owner, long id, boolean endStreak) throws Exception {
        return owner.perform(write(post(BASE + "/" + id + "/abort"), "{\"endStreak\":" + endStreak + "}"));
    }

    @Test
    void searchesTheOpeningList() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            owner.perform(get(BASE + "/openings").param("query", " london ").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.openings[0].name").value("London System"))
                    .andExpect(jsonPath("$.openings[0].botSide").value("white"));
            for (String query : List.of("", " a ", "x".repeat(81))) {
                owner.perform(get(BASE + "/openings").param("query", query).cookie(SESSION))
                        .andExpect(status().isBadRequest());
            }
        }
    }

    @Test
    void refusesMisshapenRequestsAndAMissingBenchmark() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            for (String body : List.of(
                    "{}",
                    "{\"rating\":1500,\"minutes\":10}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[]}",
                    "{\"rating\":1500,\"minutes\":10,\"side\":\"red\",\"openings\":[]}",
                    "{\"rating\":350,\"minutes\":10,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1525,\"minutes\":10,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":3250,\"minutes\":10,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1500,\"minutes\":0,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1500,\"minutes\":181,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1500,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1500,\"minutes\":10,\"timed\":true,\"casual\":true,\"side\":\"white\",\"openings\":[]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[null]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[{}]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[{\"repertoireId\":1,\"name\":\"London System\"}]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[{\"repertoireId\":0}]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[{\"name\":\"" + "x".repeat(161) + "\"}]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[{\"name\":\"No Such Opening\"}]}",
                    "{\"rating\":1500,\"minutes\":10,\"openings\":[" + "{\"name\":\"London System\"},".repeat(50)
                            + "{\"name\":\"London System\"}]}")) {
                owner.perform(write(post(BASE), body)).andExpect(status().isBadRequest());
            }
            owner.perform(write(post(BASE), "{\"rating\":1500,\"minutes\":10,\"openings\":[{\"repertoireId\":999}]}"))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("repertoire_not_found"));

            long id = id(owner.perform(write(post(BASE), CARO_KANN)).andReturn());
            for (String body : List.of("{}", "{\"move\":\"e2e9\"}", "{\"move\":\"e2e4 quit\"}", "{\"move\":\"e2e5\"}")) {
                owner.perform(write(post(BASE + "/" + id + "/moves/0"), body)).andExpect(status().isBadRequest());
            }
            owner.perform(write(post(BASE + "/" + id + "/abort"), "{}")).andExpect(status().isBadRequest());
            owner.perform(write(post(BASE + "/" + id + "/abort"), null)).andExpect(status().isBadRequest());
            for (String path : List.of("/0/resign", "/0/draw", "/0/clock", "/0/take-backs/2", "/0/hints/0", "/" + id + "/hints/600", "/" + id + "/take-backs/-1",
                    "/" + id + "/replies/600", "/" + id + "/replies/-1")) {
                owner.perform(write(post(BASE + path), null)).andExpect(status().isBadRequest());
            }

            profile = null;
            MockMvc other = mvc(application, sealed -> LichessSessionAuthorization.local("other-id"));
            other.perform(write(post(BASE), CARO_KANN))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("engine_profile_missing"));
        }
    }

    @Test
    void refusesOtherAccountsForeignOriginsAndDisconnectedRequests() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            long id = id(owner.perform(write(post(BASE), CARO_KANN)).andReturn());
            MockMvc other = mvc(application, sealed -> LichessSessionAuthorization.local("other-id"));
            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));

            other.perform(get(BASE).cookie(SESSION)).andExpect(jsonPath("$.game").isEmpty());
            disconnected.perform(get(BASE)).andExpect(status().isUnauthorized());
            disconnected.perform(get(BASE + "/openings").param("query", "london")).andExpect(status().isUnauthorized());
            String game = BASE + "/" + id;
            record Write(String path, String body) {}
            for (Write write : List.of(new Write(BASE, CARO_KANN), new Write(game + "/moves/0", "{\"move\":\"e2e4\"}"),
                    new Write(game + "/replies/0", null), new Write(game + "/resign", null), new Write(game + "/draw", null),
                    new Write(game + "/abort", "{\"endStreak\":true}"), new Write(game + "/take-backs/0", null), new Write(game + "/hints/0", null),
                    new Write(game + "/clock", null))) {
                disconnected.perform(write(post(write.path()), write.body())).andExpect(status().isUnauthorized());
                MockHttpServletRequestBuilder foreign = post(write.path()).cookie(SESSION)
                        .header("Origin", "https://evil.example").contentType(MediaType.APPLICATION_JSON);
                owner.perform(write.body() == null ? foreign : foreign.content(write.body()))
                        .andExpect(status().isForbidden());
                if (!write.path().equals(BASE)) {
                    other.perform(write(post(write.path()), write.body()))
                            .andExpect(status().isNotFound())
                            .andExpect(jsonPath("$.error").value("bot_game_not_found"));
                }
            }
            assertThat(engine.ratings).isEmpty();
            assertThat(application.getBean(JdbcTemplate.class)
                    .queryForList("SELECT ply FROM training_bot_game", Integer.class)).containsExactly(0);
        }
    }

    @Test
    void aFirstGameStartsAtTheAppsRating() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            mvc.perform(get("/api/training/bot-games").cookie(SESSION))
                    .andExpect(jsonPath("$.choices.standardRating").value(1500));
            application.getBean(PuzzleLevel.class).chooseRating(1690);
            mvc.perform(get("/api/training/bot-games").cookie(SESSION))
                    .andExpect(jsonPath("$.choices.standardRating").value(1650));
        }
    }

    private MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        BotGames games = application.getBean(BotGames.class);
        return MockMvcBuilders.standaloneSetup(new BotGameController(authorizer, games,
                new BotGamePlay(games, engine, judge, new Random(1)), application.getBean(Repertoires.class),
                new EngineBenchmark() {
                    @Override
                    public Optional<EngineProfile> currentProfile() {
                        return Optional.ofNullable(profile);
                    }

                    @Override
                    public boolean canSearch() {
                        return profile != null;
                    }

                    @Override
                    public BenchmarkResult run() {
                        throw new UnsupportedOperationException();
                    }
                }, application.getBean(PuzzleLevel.class))).build();
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request, String body) {
        request.cookie(SESSION).header("Origin", ORIGIN);
        return body == null ? request : request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static long id(MvcResult result) throws Exception {
        return Long.parseLong(result.getResponse().getContentAsString().replaceAll("^\\{\"id\":(\\d+),.*$", "$1"));
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }

    /** Plays the first legal move, and records the rating it was asked for. */
    private static final class ScriptedPlayer implements EnginePlayer {

        final List<Integer> ratings = new ArrayList<>();
        Status status = Status.READY;
        String move;

        @Override
        public Result move(ExplorerPosition position, int rating) {
            if (status != Status.READY) {
                return Result.failed(status);
            }
            ratings.add(rating);
            move = position.legalMoves().getFirst();
            return new Result(Status.READY, move);
        }
    }
}
