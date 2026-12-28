package com.chesstweek.practice.web;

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
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.practice.application.GuidedGamePlay;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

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
    private final ScriptedExplorer explorer = new ScriptedExplorer();

    @Test
    void playsAGameWithEachMoveReviewedAndStockfishsReply() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));

            mvc.perform(get(BASE + "/games").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ratings.lowest").value(400))
                    .andExpect(jsonPath("$.ratings.highest").value(3200))
                    .andExpect(jsonPath("$.ratings.standard").value(1500))
                    .andExpect(jsonPath("$.games").isEmpty());
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1700}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.rating").value(1700))
                    // Without a named opponent, the most played reply is played.
                    .andExpect(jsonPath("$.opponent.kind").value("common_replies"))
                    .andExpect(jsonPath("$.opponent.from").value(1))
                    .andReturn());

            // A move with an error is kept at once, with its review (owner decision, 2026-12-09).
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.moves[0].san").value("e4"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].state").value("kept"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].helpLevel").value("cues"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.label").value("inaccuracy"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.bestLineSan[0]").value("d4"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.answerLineSan[0]").value("e5"))
                    // Stockfish's second choice from the same search, shown on request.
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.secondLine[0]").value("c2c4"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.secondLineSan[0]").value("c4"))
                    // Stockfish's evaluation after the move, for the bar beside the board.
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.whiteExpectedAfter").value(840))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.whiteCpAfter").value(-10))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.whiteMateAfter").doesNotExist())
                    .andExpect(jsonPath("$.moves[0].attempts[0].answers.test.notSure").value(true))
                    // Each move carries the exact position after it, castling rights and counters included.
                    .andExpect(jsonPath("$.moves[0].fen").value("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"))
                    .andExpect(content().string(not(containsString("finding"))));
            assertThat(engine.judged).containsExactly("e2e4");

            mvc.perform(write(post(BASE + "/games/" + id + "/replies/1"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.lastMoveSan").value("c5"))
                    .andExpect(jsonPath("$.moves[1].byOwner").value(false))
                    .andExpect(jsonPath("$.moves[1].reply").isEmpty());
            assertThat(engine.ratings).containsExactly(1700);
            // Lichess listed no replies here, so Stockfish replied at the game's rating.
            assertThat(explorer.tokens).hasSize(1);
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
                    .andExpect(jsonPath("$.games[0].judged").value(1))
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
    void withoutLichessStockfishRepliesAtTheGamesRating() throws Exception {
        try (var application = start()) {
            // The local profile is known, but there is no Lichess connection to read replies with.
            MockMvc mvc = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"black\",\"rating\":400}"))
                    .andExpect(status().isCreated())
                    .andReturn());

            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"),
                            "{\"opponent\":{\"kind\":\"common_replies\",\"from\":1,\"to\":1},\"rating\":3200}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.lastMoveSan").value("e4"))
                    .andExpect(jsonPath("$.moves[0].reply").isEmpty());
            assertThat(explorer.tokens).isEmpty();
            assertThat(engine.ratings).containsExactly(3200);

            for (int rating : new int[] {350, 1525, 3250}) {
                mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":" + rating + "}"))
                        .andExpect(status().isBadRequest());
            }
        }
    }

    @Test
    void aMoveWithoutAnErrorIsKeptAtOnceToo() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());
            engine.label = MoveJudge.Label.NONE;
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].state").value("kept"))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.label").value("none"));
        }
    }

    @Test
    void playsTheChosenRankOfTheMostPlayedRepliesAndStockfishWhereNoneArePlayed() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"),
                            "{\"side\":\"black\",\"rating\":1600,\"opponent\":{\"kind\":\"common_replies\",\"from\":2,\"to\":2}}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.opponent.kind").value("common_replies"))
                    .andExpect(jsonPath("$.opponent.from").value(2))
                    .andExpect(jsonPath("$.opponent.to").value(2))
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andReturn());

            // Listed out of order and with an illegal and an unplayed move: d4 is the second most played.
            explorer.moves = List.of(move("e2e4", 5000), move("e2e5", 9000), move("g1f3", 0), move("d2d4", 3000), move("c2c4", 800));
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.lastMoveSan").value("d4"))
                    .andExpect(jsonPath("$.moves[0].reply.rank").value(2))
                    .andExpect(jsonPath("$.moves[0].reply.listed").value(3))
                    .andExpect(jsonPath("$.moves[0].reply.games").value(3000))
                    .andExpect(content().string(not(containsString("liu_private_token_123"))));
            // Lichess is asked with the owner's token for Rapid games rated 1400-1999; Stockfish plays nothing.
            assertThat(explorer.tokens).containsExactly("liu_private_token_123");
            assertThat(explorer.speeds).isEqualTo(java.util.Set.of(OpeningExplorer.Speed.RAPID));
            assertThat(explorer.ratings).isEqualTo(java.util.Set.of(OpeningExplorer.RatingGroup.R1400,
                    OpeningExplorer.RatingGroup.R1600, OpeningExplorer.RatingGroup.R1800));
            assertThat(engine.ratings).isEmpty();

            engine.label = MoveJudge.Label.NONE;
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/1"), E4.replace("e2e4", "d7d5")))
                    .andExpect(status().isOk());
            // A pause asked by Lichess leaves the game as it was, to ask again.
            explorer.status = OpeningExplorer.Answer.Status.RATE_LIMITED;
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"), null))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("lichess_rate_limited"));
            explorer.status = OpeningExplorer.Answer.Status.UNAVAILABLE;
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"), null))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("lichess_unavailable"));
            assertThat(engine.ratings).isEmpty();

            // Where no games at this level reached the position, Stockfish plays at the game's rating.
            explorer.status = OpeningExplorer.Answer.Status.SUCCESS;
            explorer.moves = List.of();
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ply").value(3))
                    .andExpect(jsonPath("$.moves[2].reply").isEmpty());
            assertThat(engine.ratings).containsExactly(1600);
            mvc.perform(write(post(BASE + "/games/" + id + "/save"), "{}")).andExpect(status().isOk());
            mvc.perform(get(BASE + "/games").cookie(SESSION))
                    .andExpect(jsonPath("$.games[0].opponent.kind").value("common_replies"))
                    .andExpect(jsonPath("$.games[0].opponent.from").value(2));
        }
    }

    @Test
    void playsTheRepliesTheOwnerChoosesAndTheSettingsSentWithEachReply() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"),
                    "{\"side\":\"black\",\"rating\":1500,\"opponent\":{\"kind\":\"common_replies\",\"from\":1,\"to\":1}}")).andReturn());

            // Manual: the owner's chosen reply is played without asking Lichess or Stockfish.
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/0"), "{\"move\":\"d2d4\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.lastMoveSan").value("d4"))
                    .andExpect(jsonPath("$.moves[0].manual").value(true))
                    .andExpect(jsonPath("$.moves[0].reply").isEmpty());
            assertThat(explorer.tokens).isEmpty();
            assertThat(engine.ratings).isEmpty();

            // Auto with the current choices: the 2nd most played.
            engine.label = MoveJudge.Label.NONE;
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/1"), E4.replace("e2e4", "d7d5"))).andExpect(status().isOk());
            explorer.moves = List.of(move("c2c4", 900), move("g1f3", 500));
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"),
                            "{\"opponent\":{\"kind\":\"common_replies\",\"from\":2,\"to\":2},\"rating\":1900}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.lastMoveSan").value("Nf3"))
                    .andExpect(jsonPath("$.moves[2].reply.rank").value(2))
                    .andExpect(jsonPath("$.opponent.from").value(2))
                    .andExpect(jsonPath("$.rating").value(1900));

            // Flipping the board: the owner takes White, which is the opponent's to move now, then back.
            mvc.perform(write(post(BASE + "/games/" + id + "/side/2"), null)).andExpect(status().isConflict());
            mvc.perform(write(post(BASE + "/games/" + id + "/side/3"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ownerSide").value("white"))
                    .andExpect(jsonPath("$.phase").value("engine_to_move"));
            mvc.perform(write(post(BASE + "/games/" + id + "/side/3"), null))
                    .andExpect(jsonPath("$.ownerSide").value("black"))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"));

            for (String body : List.of("{\"move\":\"d7d9\"}", "{\"move\":\"d7d5\",\"rating\":1500}",
                    "{\"opponent\":{\"kind\":\"common_replies\",\"from\":3,\"to\":1},\"rating\":1500}",
                    "{\"opponent\":{\"kind\":\"common_replies\",\"from\":1,\"to\":1}}",
                    "{\"rating\":1500}")) {
                mvc.perform(write(post(BASE + "/games/" + id + "/replies/3"), body)).andExpect(status().isBadRequest());
            }
            // A stale reply request does not change the opponent or the rating.
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"),
                            "{\"opponent\":{\"kind\":\"common_replies\",\"from\":7,\"to\":7},\"rating\":2500}"))
                    .andExpect(status().isConflict());
            mvc.perform(get(BASE + "/games/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.opponent.from").value(2))
                    .andExpect(jsonPath("$.rating").value(1900));
            // An illegal or stale chosen reply changes nothing.
            mvc.perform(write(post(BASE + "/games/" + id + "/side/3"), null)).andExpect(status().isOk());
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/3"), "{\"move\":\"e1e8\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("illegal_training_move"));
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/2"), "{\"move\":\"c2c4\"}"))
                    .andExpect(status().isConflict());
            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(write(post(BASE + "/games/" + id + "/replies/3"), "{\"move\":\"c7c5\"}"))
                    .andExpect(status().isNotFound());
            other.perform(write(post(BASE + "/games/" + id + "/side/3"), null)).andExpect(status().isNotFound());
            mvc.perform(post(BASE + "/games/" + id + "/side/3").cookie(SESSION).header("Origin", "https://evil.example"))
                    .andExpect(status().isForbidden());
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
    void startsAGameWithALineAlreadyPlayedAndNamesItsOpening() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            mvc.perform(write(post(BASE + "/games"),
                            "{\"side\":\"white\",\"rating\":1500,\"moves\":[\"e2e4\",\"c7c6\",\"d2d4\"]}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.openingPlies").value(0))
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.moves[0].byOwner").value(true))
                    .andExpect(jsonPath("$.moves[1].byOwner").value(false))
                    .andExpect(jsonPath("$.openings[0].ply").value(1))
                    .andExpect(jsonPath("$.openings[1].eco").value("B10"))
                    .andExpect(jsonPath("$.openings[1].name").value("Caro-Kann Defense"));
            String fen = "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1";
            mvc.perform(write(post(BASE + "/games"), "{\"side\":\"black\",\"rating\":1500,\"from\":\"" + fen + "\"}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.startFen").value(fen))
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.openings").isEmpty());
            assertThat(engine.calls).hasValue(0);
        }
    }

    @Test
    void refusesALineThatIsNotLegalOrTooLong() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            String mated = "R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1";
            for (String line : List.of("\"moves\":[\"e2e5\"]", "\"moves\":[\"e4\"]", "\"moves\":[null]", "\"moves\":[\"\"]",
                    "\"from\":\"bad\"", "\"from\":\"\"", "\"from\":\"" + mated + "\"",
                    "\"moves\":[\"f2f3\",\"e7e5\",\"g2g4\",\"d8h4\"]",
                    "\"moves\":[" + "\"e2e4\",".repeat(200) + "\"e2e4\"]",
                    "\"moves\":[\"e2e4\"],\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":2")) {
                mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500," + line + "}"))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            mvc.perform(write(post(BASE + "/games"), "{\"rating\":1500,\"moves\":[\"e2e4\"]}"))
                    .andExpect(status().isBadRequest());

            String body = "{\"side\":\"white\",\"rating\":1500,\"moves\":[\"e2e4\"]}";
            mvc.perform(post(BASE + "/games").cookie(SESSION).header("Origin", "https://evil.example")
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isForbidden());
            mvc(application, sealed -> LichessSessionAuthorization.disconnected(false))
                    .perform(write(post(BASE + "/games"), body)).andExpect(status().isUnauthorized());
            mvc.perform(get(BASE + "/games").cookie(SESSION)).andExpect(jsonPath("$.games").isEmpty());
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
                    "{\"rating\":1025,\"game\":{\"source\":\"lichess\",\"id\":\"game0001\"},\"ply\":0}",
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
    void takingBackReturnsToThePositionBeforeAndKeepsTheTryRecorded() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0"), E4)).andExpect(status().isOk());
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/1"), null)).andExpect(status().isOk());

            // A reply can be taken back on its own: the other side moves again there.
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/1/take-back"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.ply").value(1));
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/take-back"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("owner_to_move"))
                    .andExpect(jsonPath("$.ply").value(0))
                    .andExpect(jsonPath("$.retriedHere[0].move").value("e2e4"))
                    .andExpect(jsonPath("$.retriedHere[0].state").value("retried"))
                    // Stockfish's review of the retried move stays hidden while the owner reasons again.
                    .andExpect(jsonPath("$.retriedHere[0].review").isEmpty())
                    .andExpect(jsonPath("$.moves").isEmpty())
                    .andExpect(content().string(not(containsString("bestLine"))));
            mvc.perform(write(post(BASE + "/games/" + id + "/moves/0/take-back"), null))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("guided_game_stale"));
        }
    }

    @Test
    void keepsMovesWithoutAVerdictAndJudgesEitherSideOnRequest() throws Exception {
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"white\",\"rating\":1500}")).andReturn());
            String moves = BASE + "/games/" + id + "/moves/";

            // With the verdicts off, Stockfish is not asked at all.
            mvc.perform(write(post(moves + 0), "{\"move\":\"e2e4\",\"verdict\":false}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.phase").value("engine_to_move"))
                    .andExpect(jsonPath("$.moves[0].attempts").isEmpty());
            mvc.perform(write(post(BASE + "/games/" + id + "/replies/1"), "{\"move\":\"c7c5\"}")).andExpect(status().isOk());
            assertThat(engine.calls).hasValue(0);

            engine.judgeStatus = MoveJudge.Status.ENGINE_BUSY;
            mvc.perform(write(post(moves + "1/verdict"), null))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error").value("engine_busy"));
            engine.judgeStatus = MoveJudge.Status.READY;
            mvc.perform(write(post(moves + "1/verdict"), null))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.moves[0].attempts").isEmpty())
                    .andExpect(jsonPath("$.moves[1].attempts[0].state").value("kept"))
                    .andExpect(jsonPath("$.moves[1].attempts[0].review.bestLineSan[0]").value("e5"));
            mvc.perform(write(post(moves + "0/verdict"), null))
                    .andExpect(jsonPath("$.moves[0].attempts[0].review.bestLineSan[0]").value("d4"));
            // A verdict is worked out once.
            mvc.perform(write(post(moves + "0/verdict"), null)).andExpect(status().isOk());
            assertThat(engine.judged).containsExactly("c7c5", "e2e4");

            mvc.perform(write(post(moves + "2/verdict"), null)).andExpect(status().isConflict());
            mvc.perform(write(post(moves + "600/verdict"), null)).andExpect(status().isBadRequest());
            for (String body : List.of("{\"verdict\":false}", "{\"move\":\"g1f9\",\"verdict\":false}",
                    "{\"move\":\"g1f3\",\"verdict\":false,\"helpLevel\":\"cues\"}", "{\"move\":\"g1f3\"}")) {
                mvc.perform(write(post(moves + 2), body))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }

            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(write(post(moves + "0/verdict"), null)).andExpect(status().isNotFound());
            other.perform(write(post(moves + 2), "{\"move\":\"g1f3\",\"verdict\":false}")).andExpect(status().isNotFound());
            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            disconnected.perform(write(post(moves + "0/verdict"), null)).andExpect(status().isUnauthorized());
            disconnected.perform(write(post(moves + 2), "{\"move\":\"g1f3\",\"verdict\":false}"))
                    .andExpect(status().isUnauthorized());
            for (String path : List.of("0/verdict", "2")) {
                mvc.perform(post(moves + path).cookie(SESSION).header("Origin", "https://evil.example")
                                .contentType(MediaType.APPLICATION_JSON).content("{\"move\":\"g1f3\",\"verdict\":false}"))
                        .andExpect(status().isForbidden());
            }
            assertThat(engine.judged).hasSize(2);
        }
    }

    @Test
    void withStockfishsRepliesOffOnlyLichessMovesArePlayed() throws Exception {
        String settings = "{\"opponent\":{\"kind\":\"common_replies\",\"from\":1,\"to\":1},\"rating\":1500,\"stockfish\":false}";
        try (var application = start()) {
            MockMvc mvc = mvc(application, sealed -> connected("owner-id"));
            long id = id(mvc.perform(write(post(BASE + "/games"), "{\"side\":\"black\",\"rating\":1500}")).andReturn());
            String replies = BASE + "/games/" + id + "/replies/";

            // No games left, or no connection: nothing is played, and the owner can move for the opponent.
            mvc.perform(write(post(replies + 0), settings))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("no_replies_left"));
            mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"))
                    .perform(write(post(replies + 0), settings))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error").value("no_replies_left"));
            assertThat(engine.ratings).isEmpty();
            mvc.perform(write(post(replies + 0), "{\"move\":\"d2d4\",\"stockfish\":false}")).andExpect(status().isBadRequest());

            explorer.moves = List.of(move("d2d4", 3000));
            mvc.perform(write(post(replies + 0), settings))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.lastMoveSan").value("d4"));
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
                    .andExpect(jsonPath("$.ply").value(1));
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
            other.perform(write(post(BASE + "/games/" + id + "/moves/0/take-back"), null)).andExpect(status().isNotFound());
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
                    "{\"side\":\"white\",\"rating\":1319}", "{\"side\":\"white\",\"rating\":3191}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"humans\"}}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"common_replies\"}}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"common_replies\",\"from\":0,\"to\":2}}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"common_replies\",\"from\":3,\"to\":2}}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"common_replies\",\"from\":1,\"to\":13}}",
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"stockfish\",\"from\":1,\"to\":1}}",
                    // Stockfish is no longer an opponent to start against.
                    "{\"side\":\"white\",\"rating\":1500,\"opponent\":{\"kind\":\"stockfish\"}}")) {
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
            disconnected.perform(write(post(BASE + "/games/" + id + "/replies/0"), null))
                    .andExpect(status().isUnauthorized());
            disconnected.perform(write(post(BASE + "/games/" + id + "/moves/0/take-back"), null))
                    .andExpect(status().isUnauthorized());
            owner.perform(post(BASE + "/games/" + id + "/moves/0/take-back").cookie(SESSION)
                            .header("Origin", "https://evil.example"))
                    .andExpect(status().isForbidden());
            assertThat(engine.judged).isEmpty();
            assertThat(explorer.tokens).isEmpty();
        }
    }

    @Test
    void everyEngineStatusButReadyIsAnEngineFailure() {
        for (MoveJudge.Status status : MoveJudge.Status.values()) {
            if (status != MoveJudge.Status.READY) {
                assertThat(GuidedGamePlay.Failure.of(status).name()).isEqualTo(status.name());
            }
        }
        for (EnginePlayer.Status status : EnginePlayer.Status.values()) {
            if (status != EnginePlayer.Status.READY) {
                assertThat(GuidedGamePlay.Failure.of(status).name()).isEqualTo(status.name());
            }
        }
    }

    @Test
    void stockfishStartsAtTheAppsRating() throws Exception {
        try (ConfigurableApplicationContext application = start()) {
            MockMvc mvc = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            application.getBean(PuzzleLevel.class).chooseRating(1690);
            mvc.perform(get("/api/training/guided-game/games").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ratings.standard").value(1650));
        }
    }

    @Test
    void theGameRatingsAreTheEnginePlayersRange() {
        assertThat(GuidedGames.MIN_RATING).isEqualTo(EnginePlayer.MIN_RATING);
        assertThat(GuidedGames.MAX_RATING).isEqualTo(EnginePlayer.FULL_STRENGTH);
        assertThat(GuidedGames.MAX_LINE_MOVES).isEqualTo(MoveJudge.MAX_LINE_MOVES);
        assertThat(GuidedGames.MAX_REPLY_RANK).isEqualTo(OpeningExplorer.LISTED_MOVES);
    }

    private MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        GuidedGames games = application.getBean(GuidedGames.class);
        return MockMvcBuilders.standaloneSetup(new GuidedGameController(authorizer, games,
                new GuidedGamePlay(games, engine, engine, GuidedGameControllerTest::review, explorer, new java.util.Random(1)),
                new Shortlists(), (account, refs) -> Map.of(), application.getBean(PuzzleLevel.class))).build();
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
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }

    private static OpeningExplorer.NextMove move(String uci, long games) {
        return new OpeningExplorer.NextMove(uci, uci, 1700, new OpeningExplorer.Results(games, 0, 0), null);
    }

    /** Answers the Lichess explorer with {@code moves}, or fails with {@code status}; records each request. */
    private static final class ScriptedExplorer implements OpeningExplorer {

        final List<String> tokens = new ArrayList<>();
        java.util.Set<Speed> speeds;
        java.util.Set<RatingGroup> ratings;
        List<NextMove> moves = List.of();
        Answer.Status status = Answer.Status.SUCCESS;

        @Override
        public Answer masters(ExplorerPosition position) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Answer lichess(String accessToken, ExplorerPosition position, java.util.Set<Speed> speeds,
                java.util.Set<RatingGroup> ratings) {
            tokens.add(accessToken);
            this.speeds = speeds;
            this.ratings = ratings;
            if (status != Answer.Status.SUCCESS) {
                return Answer.failed(status, null);
            }
            return Answer.success(new Statistics(null, new Results(1, 0, 0), moves, List.of(), Instant.EPOCH, false));
        }

        @Override
        public GameAnswer mastersGame(String gameId) {
            throw new UnsupportedOperationException();
        }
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
                    "none", false, better, better, 1000, 840, 160, "none",
                    List.of(line(better), line(before.whiteToMove() ? "c2c4" : "c7c5")), List.of(), List.of(), null, null);
            return new MoveJudge.Result(MoveJudge.Status.READY, new MoveJudge.Judgement(
                    false, label, MoveJudge.MateEvent.NONE, 8.0, 1000, 840,
                    new MoveJudge.Score(20, null), List.of(better, "a1a8"), new MoveJudge.Score(-10, null),
                    List.of(answer), MoveJudge.Ending.NONE, review));
        }

        private static GameReviews.Line line(String move) {
            return new GameReviews.Line(move, move, 10, null, 300, 400, 300, List.of(move), List.of(move));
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
