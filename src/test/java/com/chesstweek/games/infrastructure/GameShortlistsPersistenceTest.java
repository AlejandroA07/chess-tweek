package com.chesstweek.games.infrastructure;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.GameCatalog;
import com.chesstweek.games.api.GameCatalogPage;
import com.chesstweek.games.api.GameCatalogQuery;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.games.api.ImportedGameArchive;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.games.application.GameCatalogStore;

import static org.assertj.core.api.Assertions.assertThat;

/** Favorite games and the most recently analyzed games, over the real database. */
class GameShortlistsPersistenceTest {

    private static final String OWNER = "owner";
    private static final String OTHER = "other";
    private static final Instant RETRIEVED = Instant.parse("2026-12-01T12:00:00Z");

    @TempDir
    Path directory;

    @Test
    void favoritesAreTheAccountsOwnStarredGamesMostRecentlyStarredFirst() throws Exception {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            GameShortlists shortlists = application.getBean(GameShortlists.class);
            store(application, OWNER, "game0001", "game0002");
            store(application, OTHER, "game0009");

            assertThat(shortlists.star(OWNER, GameRef.lichess("game0001"))).isEqualTo(GameShortlists.StarOutcome.STARRED);
            Thread.sleep(5);
            assertThat(shortlists.star(OWNER, GameRef.lichess("game0002"))).isEqualTo(GameShortlists.StarOutcome.STARRED);
            // Starring again changes nothing; a game that is not the account's cannot be starred.
            assertThat(shortlists.star(OWNER, GameRef.lichess("game0001"))).isEqualTo(GameShortlists.StarOutcome.STARRED);
            assertThat(shortlists.star(OWNER, GameRef.lichess("game0009"))).isEqualTo(GameShortlists.StarOutcome.NOT_FOUND);
            assertThat(shortlists.star(OWNER, GameRef.lichess("nogame00"))).isEqualTo(GameShortlists.StarOutcome.NOT_FOUND);
            assertThat(refs(shortlists.favorites(OWNER))).containsExactly("game0002", "game0001");
            assertThat(shortlists.favorites(OTHER)).isEmpty();
            assertThat(shortlists.unstar(OTHER, GameRef.lichess("game0001"))).isFalse();

            assertThat(shortlists.unstar(OWNER, GameRef.lichess("game0002"))).isTrue();
            assertThat(shortlists.unstar(OWNER, GameRef.lichess("game0002"))).isFalse();
        }
        // Favorites are kept across a restart.
        try (var restarted = start(database)) {
            assertThat(refs(restarted.getBean(GameShortlists.class).favorites(OWNER))).containsExactly("game0001");
        }
    }

    @Test
    void anAccountKeepsAtMostTheFavoriteLimit() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            GameShortlists shortlists = application.getBean(GameShortlists.class);
            List<String> ids = new ArrayList<>();
            for (int index = 0; index <= GameShortlists.MAX_FAVORITES; index++) {
                ids.add("game%04d".formatted(index));
            }
            store(application, OWNER, ids.toArray(String[]::new));
            for (int index = 0; index < GameShortlists.MAX_FAVORITES; index++) {
                assertThat(shortlists.star(OWNER, GameRef.lichess(ids.get(index))))
                        .isEqualTo(GameShortlists.StarOutcome.STARRED);
            }
            assertThat(shortlists.star(OWNER, GameRef.lichess(ids.getLast()))).isEqualTo(GameShortlists.StarOutcome.FULL);
            assertThat(shortlists.favorites(OWNER)).hasSize(GameShortlists.MAX_FAVORITES);
        }
    }

    /** docs/specs/imported-page.md, decision 3. */
    @Test
    void importedGamesAreInNeitherList() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            GameRef imported = application.getBean(ImportedGameArchive.class).store(OWNER, List.of(
                    new ImportedGameArchive.ImportedGame("Black", null, List.of("e4"), CatalogGame.Result.WIN)),
                    RETRIEVED).getFirst();
            long profile = application.getBean(EngineProfileStore.class).save(new EngineProfile(
                    0, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
                    880_000, 3_540_000, RETRIEVED)).id();
            analysis(jdbc, OWNER, "import", imported.id(), "owner", profile, 1_000);

            GameShortlists shortlists = application.getBean(GameShortlists.class);
            assertThat(shortlists.recentlyAnalyzed(OWNER)).isEmpty();
            assertThat(shortlists.star(OWNER, imported)).isEqualTo(GameShortlists.StarOutcome.NOT_FOUND);
        }
    }

    @Test
    void recentlyAnalyzedListsTheTenLatestOwnAnalysesOnly() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            GameShortlists shortlists = application.getBean(GameShortlists.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            List<String> ids = new ArrayList<>();
            for (int index = 0; index < 13; index++) {
                ids.add("game%04d".formatted(index));
            }
            store(application, OWNER, ids.toArray(String[]::new));
            store(application, OTHER, "game0100");
            long profile = application.getBean(EngineProfileStore.class).save(new EngineProfile(
                    0, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
                    880_000, 3_540_000, RETRIEVED)).id();
            // Games 0 to 11 have their own moves analyzed, game 0 twice (most recently of all);
            // game 12 has only the opponent's moves analyzed, and another account's game is newer still.
            for (int index = 0; index < 12; index++) {
                analysis(jdbc, OWNER, ids.get(index), "owner", profile, 1_000L * (index + 1));
            }
            analysis(jdbc, OWNER, ids.get(0), "owner", profile, 50_000);
            analysis(jdbc, OWNER, ids.get(12), "opponent", profile, 60_000);
            analysis(jdbc, OTHER, "game0100", "owner", profile, 70_000);

            assertThat(refs(shortlists.recentlyAnalyzed(OWNER))).containsExactly(
                    "game0000", "game0011", "game0010", "game0009", "game0008",
                    "game0007", "game0006", "game0005", "game0004", "game0003");
            assertThat(refs(shortlists.recentlyAnalyzed(OTHER))).containsExactly("game0100");
        }
    }

    @Test
    void theCatalogFiltersTheAccountsAnalyzedAndNotYetAnalyzedGames() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            GameCatalog catalog = application.getBean(GameCatalog.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            store(application, OWNER, "game0001", "game0002", "game0003");
            store(application, OTHER, "game0003");
            long profile = application.getBean(EngineProfileStore.class).save(new EngineProfile(
                    0, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
                    880_000, 3_540_000, RETRIEVED)).id();
            // Game 1 has the owner's moves analyzed and game 2 only the opponent's; game 3 is
            // analyzed for the other account only, so it is not analyzed for the owner.
            analysis(jdbc, OWNER, "game0001", "owner", profile, 1_000);
            analysis(jdbc, OWNER, "game0002", "opponent", profile, 2_000);
            analysis(jdbc, OTHER, "game0003", "owner", profile, 3_000);

            assertThat(refs(catalog.games(OWNER, analysisQuery(GameCatalogQuery.AnalysisState.ANALYZED)).games()))
                    .containsExactlyInAnyOrder("game0001", "game0002");
            assertThat(refs(catalog.games(OWNER, analysisQuery(GameCatalogQuery.AnalysisState.NOT_ANALYZED)).games()))
                    .containsExactly("game0003");
            assertThat(catalog.games(OWNER, analysisQuery(GameCatalogQuery.AnalysisState.NOT_ANALYZED)).total())
                    .isEqualTo(1);
            assertThat(refs(catalog.games(OTHER, analysisQuery(GameCatalogQuery.AnalysisState.ANALYZED)).games()))
                    .containsExactly("game0003");
        }
    }

    @Test
    void theCatalogListsOnlyTheAccountsOwnFavoritesWhenAsked() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            GameCatalog catalog = application.getBean(GameCatalog.class);
            GameShortlists shortlists = application.getBean(GameShortlists.class);
            store(application, OWNER, "game0001", "game0002", "game0003");
            store(application, OTHER, "game0002");
            shortlists.star(OWNER, GameRef.lichess("game0001"));
            shortlists.star(OWNER, GameRef.lichess("game0003"));
            // The other account starred its own copy of game 2, which is not the owner's favorite.
            shortlists.star(OTHER, GameRef.lichess("game0002"));

            GameCatalogPage favorites = catalog.games(OWNER, favoritesQuery(null));
            assertThat(refs(favorites.games())).containsExactlyInAnyOrder("game0001", "game0003");
            assertThat(favorites.total()).isEqualTo(2);
            assertThat(refs(catalog.games(OTHER, favoritesQuery(null)).games())).containsExactly("game0002");
            // Favorites only combines with the other filters.
            assertThat(catalog.games(OWNER, favoritesQuery(GameRef.Source.CHESSCOM)).total()).isZero();
            // Without it, every stored game is listed.
            assertThat(catalog.games(OWNER, GameCatalogQuery.unfiltered(0, 50)).total()).isEqualTo(3);

            shortlists.unstar(OWNER, GameRef.lichess("game0001"));
            assertThat(refs(catalog.games(OWNER, favoritesQuery(null)).games())).containsExactly("game0003");
        }
    }

    private static GameCatalogQuery favoritesQuery(GameRef.Source source) {
        return new GameCatalogQuery(
                0, 50, null, null, null, null, null, null, null, null, null, GameCatalogQuery.Sort.NEWEST,
                source, true);
    }

    private static GameCatalogQuery analysisQuery(GameCatalogQuery.AnalysisState state) {
        return new GameCatalogQuery(
                0, 50, null, null, null, null, null, null, null, null, state, GameCatalogQuery.Sort.NEWEST);
    }

    private static void analysis(JdbcTemplate jdbc, String account, String gameId, String side, long profile, long at) {
        analysis(jdbc, account, "lichess", gameId, side, profile, at);
    }

    private static void analysis(
            JdbcTemplate jdbc, String account, String source, String gameId, String side, long profile, long at) {
        jdbc.update("""
                INSERT INTO game_review_analysis_version (
                    account_id, source, game_id, side, requested_perspective, analyzed_color,
                    profile_id, rules_version, phase_source, middlegame_start, move_count,
                    deep_move_count, inaccuracies, mistakes, blunders, total_loss,
                    started_at_ms, completed_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'inferred', 20, 0, 0, 0, 0, 0, 0, ?, ?)
                """, account, source, gameId, side, side.equals("owner") ? "my_moves" : "opponent_moves",
                side.equals("owner") ? "white" : "black", profile, at, at);
    }

    private static List<String> refs(List<CatalogGame> games) {
        return games.stream().map(game -> game.ref().id()).toList();
    }

    private static void store(ConfigurableApplicationContext application, String account, String... ids) {
        List<CatalogGame> games = new ArrayList<>();
        for (String id : ids) {
            games.add(new CatalogGame(
                    GameRef.lichess(id),
                    Instant.parse("2026-11-13T10:00:00Z"),
                    Instant.parse("2026-11-13T10:05:00Z"),
                    CatalogGame.Status.MATE,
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
        application.getBean(GameCatalogStore.class).save(account, games, RETRIEVED);
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
