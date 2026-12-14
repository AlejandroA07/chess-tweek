package com.chesstweek.composition.puzzleloop;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.composition.ownpuzzles.OwnPuzzleCreation;
import com.chesstweek.gamereview.AnalysisCompletionListener;
import com.chesstweek.gamereview.AnalyzedGames;
import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.GameAnalysis.Perspective;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.GameReviews.JudgedMove;
import com.chesstweek.training.PuzzleLoopPositions;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.notation.NotationType;

import static org.assertj.core.api.Assertions.assertThat;

class LoopPositionCollectionTest {

    private static final String OWNER = "owner";
    private static final GameRef GAME = GameRef.lichess("abcd1234");
    private static final Instant PLAYED = Instant.parse("2026-11-20T18:30:00Z");
    /** 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.d3 Be7 5.O-O O-O 6.c3 d6 7.h3 h6; the owner plays White. */
    private static final List<String> MOVES = List.of(
            "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8e7",
            "e1g1", "e8g8", "c2c3", "d7d6", "h2h3", "h7h6");

    @TempDir
    Path directory;

    private final FakeReviews reviews = new FakeReviews();

    @Test
    void collectsTheErrorsAndOnlyTheOrdinaryMovesThatHideNoTactic() {
        try (var application = start()) {
            collection(application, List.of()).completed(OWNER, GAME, Perspective.MY_MOVES);

            List<Map<String, Object>> rows = jdbc(application).queryForList(
                    "SELECT * FROM training_loop_game_position ORDER BY source_ply");
            // Ply 3 is in the opening, ply 9 follows an opponent error, ply 11 is decided, and
            // ply 13 carries a tactic label.
            assertThat(rows).extracting(row -> row.get("source_ply")).containsExactly(5, 7);

            Map<String, Object> error = rows.get(0);
            assertThat(error).containsEntry("account_id", OWNER)
                    .containsEntry("kind", "own_error")
                    .containsEntry("label", "mistake")
                    .containsEntry("game_id", "abcd1234")
                    .containsEntry("analysis_version_id", 11)
                    .containsEntry("previous_move_uci", "b8c6")
                    .containsEntry("position_fen", fenBefore(5))
                    // The second line is close enough to the best; the played third line is not.
                    .containsEntry("accepted_uci", "d2d4 b1c3")
                    .containsEntry("reference_uci", "d2d4 e5d4 f3d4")
                    .containsEntry("opening_name", "Italian Game");

            Map<String, Object> ordinary = rows.get(1);
            assertThat(ordinary).containsEntry("kind", "ordinary")
                    .containsEntry("label", "none")
                    .containsEntry("previous_move_uci", "g8f6")
                    // The played move counts as a checked answer for an ordinary move.
                    .containsEntry("accepted_uci", "b1c3 d2d3")
                    .containsEntry("reference_uci", "b1c3 f8c5");
        }
    }

    @Test
    void opponentMovesAndGamesWithoutAnOwnerAnalysisCollectNothing() {
        try (var application = start()) {
            LoopPositionCollection collection = collection(application, List.of());

            collection.completed(OWNER, GAME, Perspective.OPPONENT_MOVES);
            assertThat(reviews.requested).isZero();
            reviews.ownerAnalyzed = false;
            collection.completed(OWNER, GAME, Perspective.BOTH);

            assertThat(count(application)).isZero();
        }
    }

    @Test
    void hearingAboutTheSameAnalysisAgainCollectsNothingNew() {
        try (var application = start()) {
            LoopPositionCollection collection = collection(application, List.of());
            collection.completed(OWNER, GAME, Perspective.BOTH);
            collection.completed(OWNER, GAME, Perspective.MY_MOVES);

            assertThat(count(application)).isEqualTo(2);
        }
    }

    @Test
    void startupCollectsAnalyzedGamesOnceForEachRulesVersion() {
        try (var application = start()) {
            PuzzleLoopPositions positions = application.getBean(PuzzleLoopPositions.class);
            assertThat(positions.rulesVersion()).isEqualTo(LoopPositionCollection.RULES_VERSION);
            LoopPositionCollection collection = collection(application,
                    List.of(new AnalyzedGames.AnalyzedGame(OWNER, GAME)));

            // Already collected with the current rules: nothing is read.
            collection.run(null);
            assertThat(reviews.requested).isZero();

            // With no version recorded, every analyzed game is collected once, then recorded.
            jdbc(application).update("DELETE FROM training_loop_collection");
            collection.run(null);
            assertThat(count(application)).isEqualTo(2);
            assertThat(positions.rulesVersion()).isEqualTo(LoopPositionCollection.RULES_VERSION);

            int requested = reviews.requested;
            collection.run(null);
            assertThat(reviews.requested).isEqualTo(requested);
        }
    }

    @Test
    void aGameThatFailsKeepsTheOldVersionSoTheNextStartRetries() {
        try (var application = start()) {
            jdbc(application).update("DELETE FROM training_loop_collection");
            GameReviews failing = (account, game, side) -> {
                throw new IllegalStateException("Stored move does not replay");
            };
            var collection = new LoopPositionCollection(failing,
                    () -> List.of(new AnalyzedGames.AnalyzedGame(OWNER, GAME)),
                    application.getBean(PuzzleLoopPositions.class));

            assertThat(collection.collectAll()).isEqualTo(new LoopPositionCollection.Result(0, 1));
            collection.run(null);

            assertThat(application.getBean(PuzzleLoopPositions.class).rulesVersion()).isZero();
            // An unreadable list of games is logged, never thrown, so the application still starts.
            new LoopPositionCollection(reviews, () -> {
                throw new IllegalStateException("database unavailable");
            }, application.getBean(PuzzleLoopPositions.class)).run(null);
        }
    }

    @Test
    void theApplicationCollectsOnCompletionAndAtStartup() {
        try (var application = start()) {
            assertThat(application.getBeansOfType(AnalysisCompletionListener.class).values())
                    .hasAtLeastOneElementOfType(LoopPositionCollection.class)
                    .hasAtLeastOneElementOfType(OwnPuzzleCreation.class)
                    .hasSize(2);
        }
    }

    private LoopPositionCollection collection(
            ConfigurableApplicationContext application, List<AnalyzedGames.AnalyzedGame> analyzed) {
        return new LoopPositionCollection(
                reviews, () -> analyzed, application.getBean(PuzzleLoopPositions.class));
    }

    /** Serves My Moves for the game with one move of each kind the rules tell apart. */
    private static final class FakeReviews implements GameReviews {

        int requested;
        boolean ownerAnalyzed = true;

        @Override
        public Optional<GameReview> review(String accountId, GameRef game, Side side) {
            requested++;
            if (!OWNER.equals(accountId) || !GAME.equals(game) || side != Side.MY_MOVES || !ownerAnalyzed) {
                return Optional.empty();
            }
            List<JudgedMove> moves = List.of(
                    judged(1, "none", "opening", List.of(line(List.of("e2e4"), 1000)), List.of()),
                    judged(3, "none", "opening", List.of(line(List.of("g1f3"), 1000)), List.of()),
                    judged(5, "mistake", "middlegame", List.of(
                            line(List.of("d2d4", "e5d4", "f3d4"), 1100),
                            line(List.of("b1c3", "f8c5"), 1000),
                            line(List.of("f1c4", "f8c5"), 700)), List.of()),
                    judged(7, "none", "middlegame", List.of(
                            line(List.of("b1c3", "f8c5"), 1040),
                            line(List.of("d2d3", "f8e7"), 1000)), List.of()),
                    judged(9, "none", "middlegame", List.of(line(List.of("e1g1", "e8g8"), 1300)), List.of()),
                    judged(11, "none", "middlegame", List.of(line(List.of("c2c3", "d7d6"), 1800)), List.of()),
                    judged(13, "none", "middlegame", List.of(line(List.of("h2h3", "h7h6"), 1000)),
                            List.of(new GameReviews.Tactic("pin", "missed", "bishop", "g5", List.of()))));
            // White's expected score at each position index: only the opponent's 8th move (ply 8,
            // from index 7 to 8) hands White more than an inaccuracy.
            List<GameReviews.PositionEvaluation> evaluations = new ArrayList<>();
            for (int index = 0; index <= MOVES.size(); index++) {
                int white = index >= 8 ? 1300 : index == 6 ? 1040 : 1000;
                evaluations.add(new GameReviews.PositionEvaluation(index, white, null, null));
            }
            SideReview selected = new SideReview(Side.MY_MOVES, 11, "white", "Stockfish 19", 1, 1,
                    PLAYED, true, null, evaluations, moves);
            return Optional.of(new GameReview(catalogGame(), fenBefore(1), plies(), null, null, null, selected));
        }
    }

    /** A line whose expected score for the side to move is {@code expected}, 0 to 2000. */
    private static GameReviews.Line line(List<String> pv, int expected) {
        int draw = expected >= 1500 ? 100 : 500;
        int win = (expected - draw) / 2;
        return new GameReviews.Line(pv.getFirst(), pv.getFirst(), 30, null, win, draw,
                1000 - win - draw, pv, pv);
    }

    private static JudgedMove judged(
            int ply, String label, String phase, List<GameReviews.Line> before, List<GameReviews.Tactic> tactics) {
        String played = MOVES.get(ply - 1);
        return new JudgedMove(ply, played, played, fenBefore(ply), phase, "deep", label, "none",
                before.getFirst().move().equals(played), before.getFirst().move(), before.getFirst().move(),
                1000, 900, 100, "none", before, List.of(), tactics, null, null);
    }

    private static List<GameReviews.Ply> plies() {
        var plies = new ArrayList<GameReviews.Ply>();
        for (int ply = 1; ply <= MOVES.size(); ply++) {
            plies.add(new GameReviews.Ply(ply, ply % 2 == 1 ? "white" : "black",
                    MOVES.get(ply - 1), MOVES.get(ply - 1), fenBefore(ply + 1)));
        }
        return plies;
    }

    /** The position move {@code ply} was played from. */
    private static String fenBefore(int ply) {
        var game = new ChessGame();
        game.playMoves(NotationType.UCI, MOVES.subList(0, ply - 1));
        return game.getFen();
    }

    private static CatalogGame catalogGame() {
        return new CatalogGame(
                GAME, PLAYED, PLAYED.plusSeconds(600), CatalogGame.Status.RESIGN,
                CatalogGame.Result.LOSS, CatalogGame.Color.WHITE, 1500, null,
                new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480,
                        null, null),
                CatalogGame.Speed.BLITZ, true, CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(300, 0, null),
                new CatalogGame.Opening("C50", "Italian Game", 5), null,
                "e4 e5 Nf3 Nc6 Bc4 Nf6", null, List.of(), true);
    }

    private static int count(ConfigurableApplicationContext application) {
        return jdbc(application).queryForObject(
                "SELECT COUNT(*) FROM training_loop_game_position", Integer.class);
    }

    private static JdbcTemplate jdbc(ConfigurableApplicationContext application) {
        return application.getBean(JdbcTemplate.class);
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
