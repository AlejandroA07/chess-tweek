package com.chesstweek.composition.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.composition.guidedgame.GuidedGamePlay;
import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.EnginePlayer;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.GameShortlists;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.GuidedGames;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The Guided Game endpoints over the real game service and database, with a scripted engine. */
class GuidedGameControllerTest {

    private static final String BASE = "/api/training/guided-game";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String E4 = """
            {"helpLevel":"cues",
             "answers":{"read":{"text":"Nothing changed yet."},
                        "choose":{"text":"Take the centre."},
                        "test":{"notSure":true},
                        "verify":{"text":"e4 is safe."}},
             "move":"e2e4"}
            """;

    @TempDir
    Path directory;

    private final ScriptedEngine engine = new ScriptedEngine();

    @Test
    void playsAGameThroughReviewKeepAndStockfishsReply() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));

            mvc.perform(get(BASE + "/games").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ratings.lowest").value(1320))
                    .andExpect(jsonPath("$.ratings.highest").value(3190))
                    .andExpect(jsonPath("$.ratings.standard").value(1500))
                    .andExpect(jsonPath("$.games").isEmpty());
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1700}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.rating").value(1700))
                    .andExpect(jsonPath("$.pending").isEmpty())
                    .andReturn());

            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("review"))
                    .andExpect(jsonPath("$.pending.moveSan").value("e4"))
                    .andExpect(jsonPath("$.pending.helpLevel").value("cues"))
                    .andExpect(jsonPath("$.pending.review.label").value("inaccuracy"))
                    .andExpect(jsonPath("$.pending.review.bestLineSan[0]").value("d4"))
                    .andExpect(jsonPath("$.pending.review.answerLineSan[0]").value("e5"))
                    .andExpect(jsonPath("$.pending.answers.test.notSure").value(true))
                    // The Game Review's finding comes back with the move under review, for its coach card.
                    .andExpect(jsonPath("$.finding.label").value("inaccuracy"))
                    .andExpect(jsonPath("$.finding.bestMoveSan").value("d2d4"));
            assertThat(engine.judged).containsExactly("e2e4");
            // The finding is not stored: reading the game again does not repeat it.
            mvc.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.phase").value("review"))
                    .andExpect(jsonPath("$.finding").isEmpty());

            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/keep"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"));
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/1"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.lastMoveSan").value("c5"))
                    .andExpect(jsonPath("$.moves[1].byOwner").value(false));
            assertThat(engine.ratings).containsExactly(1700);
            // A repeated reply request is refused rather than played twice.
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/1"), null))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("guided_game_stale"));
            assertThat(engine.ratings).hasSize(1);

            mvc.perform(write(post(BASE + "/games/" + id + "/save"), "{\"title\":\"Sicilian\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.saved").value(true))
                    .andExpect(jsonPath("$.title").value("Sicilian"));
            mvc.perform(get(BASE + "/games").cookie(SESSION))
                    .andExpect(jsonPath("$.games[0].id").value(id))
                    .andExpect(jsonPath("$.games[0].inaccuracies").value(1))
                    .andExpect(jsonPath("$.games[0].plies").value(2));
            mvc.perform(write(post(BASE + "/games/" + id + "/stop"), null))
                    .andExpect(jsonPath("$.result").value("stopped"));
            mvc.perform(write(delete(BASE + "/games/" + id), null)).andExpect(status().isNoContent());
            mvc.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("guided_game_not_found"));
        }
    }

    @Test
    void aMoveWithoutAnErrorIsKeptAtOnceWithoutAFinding() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());
            engine.label = MoveJudge.Label.NONE;
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.pending").isEmpty())
                    .andExpect(jsonPath("$.finding").isEmpty())
                    .andExpect(jsonPath("$.moves[0].attempts[0].state").value("kept"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.label").value("none"));
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/keep"), null))
                    .andExpect(status().isConflict());
        }
    }

    @Test
    void listsTheRecentlyAnalyzedAndFavoriteGamesToStartFrom() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            mvc.perform(get(BASE + "/start-games").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.recent[0].game.id").value("game0001"))
                    .andExpect(jsonPath("$.recent[0].game.ownerColor").value("white"))
                    .andExpect(jsonPath("$.recent[0].game.opponent.name").value("Rival"))
                    .andExpect(jsonPath("$.recent[0].favorite").value(true))
                    .andExpect(jsonPath("$.recent[1].game.id").value("game0002"))
                    .andExpect(jsonPath("$.recent[1].favorite").value(false))
                    .andExpect(jsonPath("$.favorites[0].game.id").value("game0001"))
                    .andExpect(jsonPath("$.favorites[0].favorite").value(true));
            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(get(BASE + "/start-games").cookie(SESSION))
                    .andExpect(jsonPath("$.recent").isEmpty())
                    .andExpect(jsonPath("$.favorites").isEmpty());
            mvc(application, sealed -> LichessSessionAuthorization.disconnected(false))
                    .perform(get(BASE + "/start-games")).andExpect(status().isUnauthorized());
        }
    }

    @Test
    void startsAGameInOneOfTheOwnersGamesAtAnyMove() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            // The owner played White in 1. e4 e5 2. Nf3 Nc6; after two moves it is their turn.
            mvc.perform(write(post(BASE + "/games"),
                            "{\"rating\":1600,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":2}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.ownerSide").value("white"))
                    .andExpect(jsonPath("$.rating").value(1600))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.openingPlies").value(2))
                    .andExpect(jsonPath("$.lastMoveSan").value("e5"))
                    .andExpect(jsonPath("$.moves[1].byOwner").value(false));
            // Further on, after 2. Nf3, Stockfish moves first; from the start, the owner does.
            mvc.perform(write(post(BASE + "/games"),
                            "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":3}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"));
            mvc.perform(write(post(BASE + "/games"),
                            "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":0}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.openingPlies").value(0))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"));
            assertThat(engine.calls).hasValue(0);
        }
    }

    @Test
    void refusesAGameThatIsNotTheOwnersOrAMovePastItsEnd() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> connected("owner-id"));
            for (String body : List.of(
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"nogame00\"},\"ply\":0}",
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":5}")) {
                owner.perform(write(post(BASE + "/games"), body))
                        .andExpect(status().isNotFound())
                        .andExpect(jsonPath("$.error").value("game_not_found"));
            }
            for (String body : List.of(
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"}}",
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":-1}",
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":201}",
                    "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"bad/id\"},\"ply\":0}",
                    "{\"rating\":1000,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":0}",
                    "{\"side\":\"white\",\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":0}")) {
                owner.perform(write(post(BASE + "/games"), body))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            String start = "{\"rating\":1500,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":0}";
            mvc(application, sealed -> connected("other-id")).perform(write(post(BASE + "/games"), start))
                    .andExpect(status().isNotFound());
            owner.perform(post(BASE + "/games").cookie(SESSION).header("Origin", "https://evil.example")
                            .contentType(MediaType.APPLICATION_JSON).content(start))
                    .andExpect(status().isForbidden());
            owner.perform(get(BASE + "/games").cookie(SESSION)).andExpect(jsonPath("$.games").isEmpty());
        }
    }

    @Test
    void retryReturnsToTheSamePositionAndKeepsTheTryRecorded() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4)).andExpect(status().isOk());

            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/retry"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.ply").value(0))
                    .andExpect(jsonPath("$.retriedHere[0].move").value("e2e4"))
                    .andExpect(jsonPath("$.retriedHere[0].state").value("retried"))
                    // Stockfish's review of the retried move stays hidden while the owner reasons again.
                    .andExpect(jsonPath("$.retriedHere[0].review").isEmpty())
                    .andExpect(content().string(not(containsString("bestLine"))));
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/keep"), null))
                    .andExpect(status().isConflict());
        }
    }

    @Test
    void anEngineFailureLeavesTheGameAsItWas() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"black\",\"rating\":1500}"))
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andReturn());

            engine.playerStatus = EnginePlayer.Status.ENGINE_BUSY;
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"), null))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("engine_busy"));
            engine.playerStatus = EnginePlayer.Status.NO_PROFILE;
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"), null))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("engine_profile_missing"));
            mvc.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.ply").value(0));

            engine.playerStatus = EnginePlayer.Status.READY;
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"), null))
                    .andExpect(jsonPath("$.lastMove").value("e2e4"));
            engine.judgeStatus = MoveJudge.Status.ENGINE_UNAVAILABLE;
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/1"),
                            E4.replace("e2e4", "c7c5")))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("engine_unavailable"));
            mvc.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.pending").isEmpty());
        }
    }

    @Test
    void refusesForeignCrossOriginDisconnectedAndMalformedRequests() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> connected("owner-id"));
            long id = id(owner.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());

            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(get(BASE + "/games/" + id).cookie(SESSION)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isNotFound())
                    .andExpect(content().string(not(containsString("e2e4"))));
            other.perform(write(delete(BASE + "/games/" + id), null)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/moves/0/retry"), null)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/moves/0/keep"), null)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/replies/0"), null)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/stop"), null)).andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/save"), "{}")).andExpect(status().isNotFound());
            other.perform(get(BASE + "/games").cookie(SESSION)).andExpect(jsonPath("$.games").isEmpty());
            owner.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.saved").value(false))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"));
            assertThat(engine.judged).isEmpty();
            assertThat(engine.ratings).isEmpty();

            owner.perform(post(BASE + "/games/" + id + "/moves/0").cookie(SESSION)
                            .header("Origin", "https://evil.example")
                            .contentType(MediaType.APPLICATION_JSON).content(E4))
                    .andExpect(status().isForbidden());
            for (String body : List.of("{}", "{\"side\":\"white\"}", "{\"side\":\"WHITE\",\"rating\":1500}",
                    "{\"side\":\"white\",\"rating\":1319}", "{\"side\":\"white\",\"rating\":3191}")) {
                owner.perform(write(post(BASE + "/games"), body)).andExpect(status().isBadRequest());
            }
            for (String body : List.of("{}", E4.replace("\"cues\"", "\"all\""), E4.replace("e2e4", "e2e9"),
                    E4.replaceAll(",\\s*\"move\":\"e2e4\"", ""))) {
                owner.perform(write(post(BASE + "/games/" + id + "/moves/0"), body))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            owner.perform(write(post(BASE + "/games/" + id + "/moves/600"), E4)).andExpect(status().isBadRequest());
            owner.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4.replace("e2e4", "e2e5")))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("illegal_training_move"));
            owner.perform(write(post(BASE + "/games/" + id + "/save"), "{\"title\":\"   \"}"))
                    .andExpect(status().isBadRequest());
            assertThat(engine.judged).isEmpty();

            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            disconnected.perform(get(BASE + "/games")).andExpect(status().isUnauthorized());
            disconnected.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isUnauthorized());
            assertThat(engine.judged).isEmpty();
        }
    }

    @Test
    void everyEngineStatusButReadyIsAnEngineFailure() {
        for (MoveJudge.Status status : MoveJudge.Status.values()) {
            if (status != MoveJudge.Status.READY) {
                assertThat(GuidedGamePlay.EngineFailure.of(status).name()).isEqualTo(status.name());
            }
        }
        for (EnginePlayer.Status status : EnginePlayer.Status.values()) {
            if (status != EnginePlayer.Status.READY) {
                assertThat(GuidedGamePlay.EngineFailure.of(status).name()).isEqualTo(status.name());
            }
        }
    }

    @Test
    void theGameRatingsAreTheEnginePlayersRange() {
        assertThat(GuidedGames.MIN_RATING).isEqualTo(EnginePlayer.MIN_RATING);
        assertThat(GuidedGames.MAX_RATING).isEqualTo(EnginePlayer.MAX_RATING);
        assertThat(GuidedGames.DEFAULT_RATING).isEqualTo(EnginePlayer.DEFAULT_RATING);
        assertThat(GuidedGames.MAX_LINE_MOVES).isEqualTo(MoveJudge.MAX_LINE_MOVES);
    }

    private MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        GuidedGames games = application.getBean(GuidedGames.class);
        return MockMvcBuilders.standaloneSetup(new GuidedGameController(authorizer, games,
                new GuidedGamePlay(games, engine, engine, GuidedGameControllerTest::review),
                new Shortlists(), (account, refs) -> Map.of())).build();
    }

    /** The owner's games: game0001 (a favorite) and game0002, both analyzed; others have none. */
    private static final class Shortlists implements GameShortlists {

        @Override
        public StarOutcome star(String accountId, GameRef game) {
            throw new UnsupportedOperationException();
        }

        @Override
        public boolean unstar(String accountId, GameRef game) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<CatalogGame> favorites(String accountId) {
            return "owner-id".equals(accountId) ? List.of(catalogGame("game0001")) : List.of();
        }

        @Override
        public List<CatalogGame> recentlyAnalyzed(String accountId) {
            return "owner-id".equals(accountId)
                    ? List.of(catalogGame("game0001"), catalogGame("game0002")) : List.of();
        }
    }

    /** The owner's stored game0001, played as White: 1. e4 e5 2. Nf3 Nc6; every other game is not stored. */
    private static Optional<GameReviews.GameReview> review(
            String accountId, GameRef game, GameReviews.Side side) {
        if (!"owner-id".equals(accountId) || !game.equals(GameRef.lichess("game0001"))) {
            return Optional.empty();
        }
        List<GameReviews.Ply> plies = List.of(
                new GameReviews.Ply(1, "white", "e4", "e2e4", ""),
                new GameReviews.Ply(2, "black", "e5", "e7e5", ""),
                new GameReviews.Ply(3, "white", "Nf3", "g1f3", ""),
                new GameReviews.Ply(4, "black", "Nc6", "b8c6", ""));
        return Optional.of(new GameReviews.GameReview(catalogGame("game0001"),
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", plies, null, null, null, null));
    }

    private static CatalogGame catalogGame(String id) {
        return new CatalogGame(
                GameRef.lichess(id),
                Instant.parse("2026-11-13T10:00:00Z"),
                Instant.parse("2026-11-13T10:05:00Z"),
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
                "e4 e5 Nf3 Nc6",
                null,
                List.of(),
                true);
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder write(
            org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, String body) {
        request.cookie(SESSION).header("Origin", ORIGIN);
        return body == null ? request : request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static long id(MvcResult result) throws Exception {
        String body = result.getResponse().getContentAsString();
        return Long.parseLong(body.replaceAll("^\\{\"id\":(\\d+),.*$", "$1"));
    }

    private static LichessSessionAuthorization connected(String account) {
        return LichessSessionAuthorization.connected(account, "ChessOwner", "liu_private_token_123");
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + directory.resolve("runtime/chess-tweek.db"),
                        "--logging.level.root=OFF");
    }

    /**
     * Judges every move as {@code label}, an inaccuracy unless set, with 1. d4 as the better move, and replies with e2e4 as
     * White or c7c5 as Black.
     */
    private static final class ScriptedEngine implements MoveJudge, EnginePlayer {

        final List<String> judged = new ArrayList<>();
        final List<Integer> ratings = new ArrayList<>();
        final AtomicInteger calls = new AtomicInteger();
        MoveJudge.Status judgeStatus = MoveJudge.Status.READY;
        MoveJudge.Label label = MoveJudge.Label.INACCURACY;
        EnginePlayer.Status playerStatus = EnginePlayer.Status.READY;

        @Override
        public MoveJudge.Result judge(ExplorerPosition before, String uci, Depth depth, Previous previous) {
            calls.incrementAndGet();
            if (judgeStatus != MoveJudge.Status.READY) {
                return MoveJudge.Result.failed(judgeStatus);
            }
            judged.add(uci);
            ExplorerPosition after = ExplorerLine.play(before, List.of(uci)).orElseThrow().end();
            String better = before.whiteToMove() ? "d2d4" : "e7e5";
            String answer = after.whiteToMove() ? "g1f3" : "e7e5";
            String name = label.name().toLowerCase(java.util.Locale.ROOT);
            var review = new GameReviews.JudgedMove(1, uci, uci, before.fen(), "opening", "quick", name,
                    "none", false, better, better, 1000, 840, 160, "none", List.of(), List.of(), List.of(), null, null);
            return new MoveJudge.Result(MoveJudge.Status.READY, new MoveJudge.Judgement(
                    false, label, MoveJudge.MateEvent.NONE, 8.0, 1000, 840,
                    new MoveJudge.Score(20, null), List.of(better, "a1a8"), new MoveJudge.Score(-10, null),
                    List.of(answer), MoveJudge.Ending.NONE, review));
        }

        @Override
        public EnginePlayer.Result move(ExplorerPosition position, int rating) {
            if (playerStatus != EnginePlayer.Status.READY) {
                return EnginePlayer.Result.failed(playerStatus);
            }
            ratings.add(rating);
            return new EnginePlayer.Result(EnginePlayer.Status.READY, position.whiteToMove() ? "e2e4" : "c7c5");
        }
    }
}
