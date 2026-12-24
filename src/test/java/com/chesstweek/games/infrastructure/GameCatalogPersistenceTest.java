package com.chesstweek.games.infrastructure;

import com.chesstweek.games.application.ExportedGame;
import com.chesstweek.games.application.GameExportBatch;
import com.chesstweek.games.application.LichessGameClient;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameCatalog;
import com.chesstweek.games.api.GameCatalogPage;
import com.chesstweek.games.api.GameCatalogQuery;
import com.chesstweek.games.api.GameCatalogWriteResult;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameRetrieval;
import com.chesstweek.games.api.GameRetrievalResult;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;

class GameCatalogPersistenceTest {

    @Test
    void catalogsValidGamesWithoutDuplicatesAndSurvivesRestart(
            @TempDir Path temporaryDirectory) {
        Path databasePath = temporaryDirectory.resolve("runtime/chess-tweek.db");

        try (var application = start(databasePath)) {
            GameRetrieval retrieval = application.getBean(GameRetrieval.class);
            GameCatalog catalog = application.getBean(GameCatalog.class);

            GameRetrievalResult first = retrieval.retrieve(
                    "liu_private_token_123", "ownerid", "ownerid", "ChessOwner", 3, null);
            GameRetrievalResult repeated = retrieval.retrieve(
                    "liu_private_token_123", "ownerid", "ownerid", "ChessOwner", 3, null);

            assertThat(first.status()).isEqualTo(GameRetrievalResult.Status.SUCCESS);
            assertThat(first.received()).isEqualTo(2);
            assertThat(first.rejected()).isEqualTo(1);
            assertThat(first.created()).isEqualTo(2);
            assertThat(first.updated()).isZero();
            assertThat(first.unchanged()).isZero();
            assertThat(repeated.received()).isEqualTo(2);
            assertThat(repeated.created()).isZero();
            assertThat(repeated.updated()).isEqualTo(1);
            assertThat(repeated.unchanged()).isEqualTo(1);
            assertThat(catalog.games("ownerid", GameCatalogQuery.unfiltered(0, 50)).games())
                    .extracting(game -> game.ref().id())
                    .containsExactly("game0003", "game0001");
            assertThat(catalog.games(
                    "another-account", GameCatalogQuery.unfiltered(0, 50)).games()).isEmpty();

            GameCatalogPage filtered = catalog.games(
                    "ownerid",
                    new GameCatalogQuery(
                            0,
                            50,
                            CatalogGame.Result.LOSS,
                            CatalogGame.Color.BLACK,
                            GameCatalogQuery.Sort.OLDEST));
            assertThat(filtered.total()).isEqualTo(1);
            assertThat(filtered.games())
                    .extracting(game -> game.ref().id())
                    .containsExactly("game0003");

            assertThat(catalog.games(
                            "ownerid",
                            new GameCatalogQuery(
                                    0, 50, null, null, GameCatalogQuery.Sort.OLDEST))
                    .games())
                    .extracting(game -> game.ref().id())
                    .containsExactly("game0001", "game0003");

            GameCatalogPage advanced = catalog.games(
                    "ownerid",
                    new GameCatalogQuery(
                            0,
                            50,
                            null,
                            null,
                            "King's Pawn",
                            GameCatalogQuery.OpponentType.BOT,
                            CatalogGame.Speed.BLITZ,
                            LocalDate.parse("2026-11-11"),
                            LocalDate.parse("2026-11-11"),
                            CatalogGame.Variant.STANDARD,
                            GameCatalogQuery.AnalysisState.ELIGIBLE,
                            GameCatalogQuery.Sort.NEWEST));
            assertThat(advanced.total()).isEqualTo(1);
            assertThat(advanced.games())
                    .extracting(game -> game.ref().id())
                    .containsExactly("game0001");

            assertThat(catalog.games(
                            "ownerid",
                            new GameCatalogQuery(
                                    0,
                                    50,
                                    null,
                                    null,
                                    "%",
                                    null,
                                    null,
                                    null,
                                    null,
                                    null,
                                    null,
                                    GameCatalogQuery.Sort.NEWEST))
                    .total())
                    .isZero();

            assertThat(catalog.games(
                            "ownerid",
                            new GameCatalogQuery(
                                    0,
                                    50,
                                    null,
                                    null,
                                    null,
                                    GameCatalogQuery.OpponentType.HUMAN,
                                    null,
                                    null,
                                    null,
                                    null,
                                    null,
                                    GameCatalogQuery.Sort.NEWEST))
                    .games())
                    .extracting(game -> game.ref().id())
                    .containsExactly("game0003");
        }

        try (var restarted = start(databasePath)) {
            List<CatalogGame> games = restarted.getBean(GameCatalog.class)
                    .games("ownerid", GameCatalogQuery.unfiltered(0, 50))
                    .games();

            assertThat(games).hasSize(2);
            CatalogGame standard = games.stream()
                    .filter(game -> game.ref().id().equals("game0001"))
                    .findFirst()
                    .orElseThrow();
            assertThat(standard.ownerResult()).isEqualTo(CatalogGame.Result.WIN);
            assertThat(standard.ownerColor()).isEqualTo(CatalogGame.Color.WHITE);
            assertThat(standard.opponent().name()).isEqualTo("Opponent");
            assertThat(standard.opponent().rating()).isEqualTo(1701);
            assertThat(standard.ownerRating()).isEqualTo(1800);
            assertThat(standard.ownerRatingChange()).isEqualTo(-4);
            assertThat(standard.opponent().title()).isEqualTo("BOT");
            assertThat(standard.opening().eco()).isEqualTo("C20");
            assertThat(standard.analysisEligible()).isTrue();

            CatalogGame variant = games.stream()
                    .filter(game -> game.ref().id().equals("game0003"))
                    .findFirst()
                    .orElseThrow();
            assertThat(variant.variant()).isEqualTo(CatalogGame.Variant.CRAZYHOUSE);
            assertThat(variant.analysisEligible()).isFalse();
            assertThat(variant.ownerRatingChange()).isNull();
        }
    }

    @Test
    void keepsTheSameIdFromTwoSourcesAsTwoGames(@TempDir Path temporaryDirectory) {
        try (var application = start(temporaryDirectory.resolve("runtime/chess-tweek.db"))) {
            var store = application.getBean(
                    com.chesstweek.games.application.GameCatalogStore.class);
            var lookup = application.getBean(
                    com.chesstweek.games.application.GameLookup.class);
            GameRef lichess = GameRef.lichess("12345678");
            GameRef chessCom = new GameRef(GameRef.Source.CHESSCOM, "12345678");
            var now = java.time.Instant.parse("2026-11-16T12:00:00Z");

            GameCatalogWriteResult first = store.save(
                    "ownerid", List.of(storedGame(lichess, 1500), storedGame(chessCom, 1300)), now);
            GameCatalogWriteResult repeated = store.save(
                    "ownerid", List.of(storedGame(chessCom, 1301)), now);

            assertThat(first).isEqualTo(new GameCatalogWriteResult(2, 0, 0));
            assertThat(repeated).isEqualTo(new GameCatalogWriteResult(0, 1, 0));
            assertThat(lookup.find("ownerid", lichess)).get()
                    .extracting(CatalogGame::ownerRating).isEqualTo(1500);
            assertThat(lookup.find("ownerid", chessCom)).get()
                    .extracting(CatalogGame::ownerRating).isEqualTo(1301);
            assertThat(application.getBean(GameCatalog.class)
                    .games("ownerid", GameCatalogQuery.unfiltered(0, 50)).games())
                    .extracting(CatalogGame::ref)
                    .containsExactlyInAnyOrder(lichess, chessCom);
            GameCatalogPage onlyChessCom = application.getBean(GameCatalog.class).games(
                    "ownerid",
                    new GameCatalogQuery(0, 50, null, null, null, null, null, null, null, null,
                            null, GameCatalogQuery.Sort.NEWEST, GameRef.Source.CHESSCOM));
            assertThat(onlyChessCom.total()).isEqualTo(1);
            assertThat(onlyChessCom.games()).extracting(CatalogGame::ref).containsExactly(chessCom);

            // The newest stored game per site and account: a later Lichess game does not count.
            store.save("ownerid", List.of(storedGame(GameRef.lichess("abcdefgh"), 1500,
                    java.time.Instant.parse("2026-11-20T10:00:00Z"))), now);
            assertThat(store.latestEndedAt("ownerid", GameRef.Source.CHESSCOM))
                    .contains(java.time.Instant.parse("2026-11-15T10:10:00Z"));
            assertThat(store.latestEndedAt("ownerid", GameRef.Source.LICHESS))
                    .contains(java.time.Instant.parse("2026-11-20T10:10:00Z"));
            assertThat(store.latestEndedAt("another", GameRef.Source.CHESSCOM)).isEmpty();
        }
    }

    private static CatalogGame storedGame(GameRef ref, int ownerRating) {
        return storedGame(ref, ownerRating, java.time.Instant.parse("2026-11-15T10:00:00Z"));
    }

    private static CatalogGame storedGame(
            GameRef ref, int ownerRating, java.time.Instant playedAt) {
        return new CatalogGame(
                ref, playedAt, playedAt.plusSeconds(600), CatalogGame.Status.RESIGN,
                CatalogGame.Result.WIN, CatalogGame.Color.WHITE, ownerRating, null,
                new CatalogGame.Opponent(
                        CatalogGame.OpponentKind.USER, "rival", "Rival", 1450, null, null),
                CatalogGame.Speed.RAPID, true, CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(600, 0, null), null, null,
                FakeLichessConfiguration.VALID_MOVES, null, List.of(), true);
    }

    private ConfigurableApplicationContext start(Path databasePath) {
        return new SpringApplicationBuilder(
                        ChessTweekApplication.class, FakeLichessConfiguration.class)
                .web(WebApplicationType.NONE)
                .run(
                        "--chess-tweek.database.path=" + MigratedDatabase.at(databasePath),
                        "--logging.level.root=OFF");
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class FakeLichessConfiguration {

        @Bean
        @Primary
        LichessGameClient fakeLichessGameClient() {
            var retrievals = new AtomicInteger();
            return (accessToken, username, count, before) -> {
                int opponentRating = retrievals.getAndIncrement() == 0 ? 1700 : 1701;
                return new GameExportBatch(List.of(
                        new ExportedGame(
                                "game0001",
                                "mate",
                                standardGame("game0001", VALID_MOVES, opponentRating)),
                        new ExportedGame(
                                "game0002",
                                "mate",
                                standardGame("game0002", "e4 e5 e4", opponentRating)),
                        new ExportedGame("game0003", "mate", variantGame())));
            };
        }

        private static String standardGame(String id, String moves, int opponentRating) {
            return """
                    {
                      "id":"%s",
                      "rated":true,
                      "variant":"standard",
                      "speed":"blitz",
                      "perf":"blitz",
                      "createdAt":1794355200000,
                      "lastMoveAt":1794355500000,
                      "status":"mate",
                      "winner":"white",
                      "players":{
                        "white":{"user":{"id":"ownerid","name":"ChessOwner"},"rating":1800,"ratingDiff":-4},
                        "black":{"user":{"id":"opponent","name":"Opponent","title":"BOT"},"rating":%d,"ratingDiff":4}
                      },
                      "clock":{"initial":300,"increment":3,"totalTime":420},
                      "clocks":[3000,3000,2970,2990],
                      "opening":{"eco":"C20","name":"King's Pawn Game","ply":2},
                      "division":{"middle":4,"end":6},
                      "moves":"%s",
                      "pgn":"[Result \\\"1-0\\\"]\\n\\n%s 1-0"
                    }
                    """.formatted(id, opponentRating, moves, moves);
        }

        private static String variantGame() {
            return """
                    {
                      "id":"game0003",
                      "rated":false,
                      "variant":"crazyhouse",
                      "speed":"rapid",
                      "perf":"crazyhouse",
                      "createdAt":1794441600000,
                      "lastMoveAt":1794441900000,
                      "status":"mate",
                      "winner":"white",
                      "players":{
                        "white":{"user":{"id":"opponent2","name":"VariantPlayer"},"rating":1600},
                        "black":{"user":{"id":"ownerid","name":"ChessOwner"},"rating":1800}
                      },
                      "clock":{"initial":600,"increment":5,"totalTime":900},
                      "moves":"e4 e5",
                      "pgn":"[Variant \\\"Crazyhouse\\\"]\\n\\n1. e4 e5 0-1"
                    }
                    """;
        }

        private static final String VALID_MOVES = "e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#";
    }
}
