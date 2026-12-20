package com.chesstweek.games.infrastructure;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.GameRef;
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
import com.chesstweek.games.application.AutomaticAnalysisQueue;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.games.application.GameCatalogStore;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The Chess.com games still waiting for an analysis of the owner's moves, over the real database. */
class AutomaticAnalysisQueuePersistenceTest {

    private static final String OWNER = "owner";
    private static final String OTHER = "other";
    private static final Instant RETRIEVED = Instant.parse("2026-12-01T12:00:00Z");

    @TempDir
    Path directory;

    @Test
    void waitingGamesAreTheAccountsEligibleChessComGamesWithoutTheOwnersMovesAnalyzed() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            AutomaticAnalysisQueue queue = application.getBean(AutomaticAnalysisQueue.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            // Played on days 1 to 5: games 1 and 2 are analyzed (owner's moves, opponent's only),
            // game 3 cannot be analyzed, and a Lichess game and another account's game are newer.
            // The other account's copy of game 5 is analyzed, which does not count for the owner.
            store(application, OWNER, chesscom("1001", 1, true), chesscom("1002", 2, true),
                    chesscom("1003", 3, false), chesscom("1004", 4, true), chesscom("1005", 5, true),
                    lichess("lichess01", 9));
            store(application, OTHER, chesscom("1009", 8, true), chesscom("1005", 5, true));
            long profile = application.getBean(EngineProfileStore.class).save(new EngineProfile(
                    0, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
                    880_000, 3_540_000, RETRIEVED)).id();
            analysis(jdbc, OWNER, "1001", "owner", profile);
            analysis(jdbc, OWNER, "1002", "opponent", profile);
            analysis(jdbc, OTHER, "1005", "owner", profile);

            assertThat(ids(queue.waiting(OWNER, GameRef.Source.CHESSCOM, 10)))
                    .containsExactly("1005", "1004", "1002");
            assertThat(ids(queue.waiting(OWNER, GameRef.Source.CHESSCOM, 1))).containsExactly("1005");
            assertThat(queue.progress(OWNER, GameRef.Source.CHESSCOM))
                    .isEqualTo(new AutomaticAnalysisQueue.Progress(4, 1));
            assertThat(queue.progress(OTHER, GameRef.Source.CHESSCOM))
                    .isEqualTo(new AutomaticAnalysisQueue.Progress(2, 1));
            assertThat(ids(queue.waiting(OTHER, GameRef.Source.CHESSCOM, 10))).containsExactly("1009");
            assertThat(queue.progress("nobody", GameRef.Source.CHESSCOM))
                    .isEqualTo(new AutomaticAnalysisQueue.Progress(0, 0));
        }
    }

    @Test
    void refusesInvalidAccountsAndLimits() {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            AutomaticAnalysisQueue queue = application.getBean(AutomaticAnalysisQueue.class);

            assertThatThrownBy(() -> queue.waiting("not valid!", GameRef.Source.CHESSCOM, 1))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> queue.waiting(OWNER, GameRef.Source.CHESSCOM, 0))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> queue.progress(null, GameRef.Source.CHESSCOM))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    private static void analysis(
            JdbcTemplate jdbc, String account, String gameId, String side, long profile) {
        jdbc.update("""
                INSERT INTO game_review_analysis_version (
                    account_id, source, game_id, side, requested_perspective, analyzed_color,
                    profile_id, rules_version, phase_source, middlegame_start, move_count,
                    deep_move_count, inaccuracies, mistakes, blunders, total_loss,
                    started_at_ms, completed_at_ms
                ) VALUES (?, 'chesscom', ?, ?, ?, ?, ?, 1, 'inferred', 20, 0, 0, 0, 0, 0, 0, 1, 1)
                """, account, gameId, side, side.equals("owner") ? "my_moves" : "opponent_moves",
                side.equals("owner") ? "white" : "black", profile);
    }

    private static List<String> ids(List<GameRef> games) {
        return games.stream().map(GameRef::id).toList();
    }

    private static CatalogGame chesscom(String id, int day, boolean eligible) {
        return game(new GameRef(GameRef.Source.CHESSCOM, id), day, eligible);
    }

    private static CatalogGame lichess(String id, int day) {
        return game(GameRef.lichess(id), day, true);
    }

    private static CatalogGame game(GameRef ref, int day, boolean eligible) {
        Instant played = Instant.parse("2026-11-01T10:00:00Z").plusSeconds(86_400L * day);
        return new CatalogGame(
                ref,
                played,
                played.plusSeconds(600),
                CatalogGame.Status.MATE,
                CatalogGame.Result.WIN,
                CatalogGame.Color.WHITE,
                1500,
                null,
                new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                CatalogGame.Speed.RAPID,
                true,
                eligible ? CatalogGame.Variant.STANDARD : CatalogGame.Variant.CHESS960,
                new CatalogGame.TimeControl(600, 0, null),
                null,
                null,
                "e4 e5",
                null,
                List.of(),
                eligible);
    }

    private static void store(
            ConfigurableApplicationContext application, String account, CatalogGame... games) {
        application.getBean(GameCatalogStore.class).save(account, new ArrayList<>(List.of(games)), RETRIEVED);
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
