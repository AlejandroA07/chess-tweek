package com.chesstweek.practice.application;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.GameCatalog;
import com.chesstweek.games.api.GameCatalogQuery;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.games.api.MyGamesExplorer;
import com.chesstweek.practice.api.Imports;
import com.chesstweek.practice.api.Imports.CreateOutcome;
import com.chesstweek.practice.api.Imports.DeleteOutcome;
import com.chesstweek.practice.api.Imports.MoveOutcome;
import com.chesstweek.practice.api.Imports.MoveResult;
import com.chesstweek.practice.api.Imports.Progress;
import com.chesstweek.puzzles.api.GamePuzzles;
import com.chesstweek.puzzles.api.OwnPuzzleTraining;
import com.chesstweek.puzzles.api.OwnPuzzles;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The Imported page over the real database, and that nothing imported shows up anywhere else. */
class ImportServiceTest {

    private static final String OWNER = "owner-id";
    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final String GAME = "[White \"Morphy\"]\n[Black \"Duke\"]\n[Result \"1-0\"]\n\n1. e4 e5 2. Nf3 d6 1-0\n\n";
    /** White mates in two: 1. Qe8+ Rxe8 2. Rxe8#. */
    private static final String EXERCISE = "[White \"Exercise 1\"]\n[FEN \"3r2k1/5ppp/8/8/4Q3/8/5PPP/4R1K1 w - - 0 1\"]\n\n"
            + "1. Qe8+ Rxe8 2. Rxe8# *\n\n";
    private static final String FEN = "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1\n";

    @TempDir
    Path directory;

    @Test
    void oneImportHoldsItsGamesAndItsPackageUnderItsTitle() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            assertThat(imports.preview(GAME + EXERCISE + FEN))
                    .isEqualTo(new Imports.Preview(Imports.ReadOutcome.READ, 1, 2, 1, List.of()));
            assertThat(imports.list(OWNER)).isEmpty();

            long id = create(imports, "My book", FEN + GAME + EXERCISE);

            assertThat(imports.list(OWNER)).singleElement().satisfies(summary -> {
                assertThat(summary.title()).isEqualTo("My book");
                assertThat(List.of(summary.games(), summary.positions(), summary.done())).containsExactly(1, 2, 0);
            });
            Imports.Detail detail = imports.detail(OWNER, id).orElseThrow();
            assertThat(detail.positions()).extracting(Imports.Position::solverMoves).containsExactly(0, 2);
            Imports.Game game = detail.games().getFirst();
            assertThat(game).extracting(Imports.Game::white, Imports.Game::black, Imports.Game::result, Imports.Game::moves)
                    .containsExactly("Morphy", "Duke", "1-0", 2);
            assertThat(imports.game(OWNER, game.gameId()).orElseThrow().importTitle()).isEqualTo("My book");
            // It opens in the game view like any other game.
            assertThat(application.getBean(GameReviews.class).review(OWNER, ref(game), null).orElseThrow().plies())
                    .extracting(GameReviews.Ply::san).containsExactly("e4", "e5", "Nf3", "d6");
        }
    }

    @Test
    void nothingImportedAppearsOutsideTheImportedPage() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            GameRef game = ref(imports.detail(OWNER, create(imports, "Games", GAME)).orElseThrow().games().getFirst());

            assertThat(application.getBean(GameCatalog.class).games(OWNER, everyGame()).total()).isZero();
            assertThat(application.getBean(MyGamesExplorer.class).statistics(OWNER,
                    ExplorerPosition.parse(START).orElseThrow(), new MyGamesExplorer.Filter(null, null, null))
                    .results().games()).isZero();
            GameShortlists shortlists = application.getBean(GameShortlists.class);
            assertThat(shortlists.star(OWNER, game)).isEqualTo(GameShortlists.StarOutcome.NOT_FOUND);
            assertThat(shortlists.favorites(OWNER)).isEmpty();

            // Its Test mode puzzles are played from the game alone, even once they are classified.
            storePuzzles(application, game);
            GamePuzzles puzzles = application.getBean(GamePuzzles.class);
            OwnPuzzleTraining training = application.getBean(OwnPuzzleTraining.class);
            List<GamePuzzles.GamePuzzle> prepared = puzzles.prepare(OWNER, game);
            assertThat(prepared).hasSize(2);
            assertNoOwnPuzzles(training);
            long run = puzzles.startRun(OWNER, game).orElseThrow().runId();
            var attempt = puzzles.next(OWNER, run).orElseThrow().attempt();
            assertThat(training.move(OWNER, attempt.attemptId(), "d2d4").completion()).isNotNull();
            assertThat(training.performance(OWNER, attempt.puzzle().id())).isPresent();
            assertNoOwnPuzzles(training);
            for (TrainingList list : TrainingList.values()) {
                assertThat(training.inList(OWNER, list, 0, 20).total()).isZero();
                assertThat(training.startSession(OWNER, list)).isEmpty();
            }
            assertThat(training.discard(OWNER, prepared.getLast().puzzle().id()))
                    .isEqualTo(OwnPuzzleTraining.ChangeOutcome.NOT_FOUND);
        }
    }

    @Test
    void aSolutionIsPlayedMoveByMoveAndProgressIsKept() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            long id = create(imports, "Mates", EXERCISE + EXERCISE + FEN);

            assertThat(imports.move(OWNER, id, 1, 0, "e4e7")).isEqualTo(new MoveResult(MoveOutcome.WRONG, null));
            assertThat(imports.move(OWNER, id, 1, 0, "e4a1")).isEqualTo(new MoveResult(MoveOutcome.ILLEGAL, null));
            assertThat(imports.move(OWNER, id, 1, 0, "e4e8")).isEqualTo(new MoveResult(MoveOutcome.CORRECT, "d8e8"));
            assertThat(imports.move(OWNER, id, 1, 1, "d8e8").outcome()).isEqualTo(MoveOutcome.NOT_FOUND);
            assertThat(imports.move(OWNER, id, 1, 2, "e1e8")).isEqualTo(new MoveResult(MoveOutcome.SOLVED, null));
            assertThat(imports.showSolution(OWNER, id, 1)).contains(List.of("e4e8", "d8e8", "e1e8"));
            assertThat(imports.showSolution(OWNER, id, 2)).isPresent();
            assertThat(imports.showSolution(OWNER, id, 3)).isEmpty();
            assertThat(imports.markSeen(OWNER, id, 2)).isFalse();
            assertThat(imports.markSeen(OWNER, id, 3)).isTrue();

            // A solved position stays solved when its solution is shown afterwards.
            assertThat(progress(imports, id)).containsExactly(Progress.SOLVED, Progress.SHOWN, Progress.SEEN);
            assertThat(imports.list(OWNER).getFirst().done()).isEqualTo(3);
            assertThat(imports.restart(OWNER, id)).isTrue();
            assertThat(progress(imports, id)).containsOnlyNulls();
        }
    }

    @Test
    void anotherMateAlsoSolvesAPosition() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            long id = create(imports, "Two mates",
                    "[FEN \"6k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 1\"]\n\n1. Rd8# *");

            assertThat(imports.move(OWNER, id, 1, 0, "a1a8").outcome()).isEqualTo(MoveOutcome.SOLVED);
        }
    }

    @Test
    void anotherAccountSeesAndChangesNothing() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            long id = create(imports, "Private", GAME + EXERCISE + FEN);
            String gameId = imports.detail(OWNER, id).orElseThrow().games().getFirst().gameId();

            assertThat(imports.list("other-id")).isEmpty();
            assertThat(imports.detail("other-id", id)).isEmpty();
            assertThat(imports.game("other-id", gameId)).isEmpty();
            assertThat(imports.move("other-id", id, 1, 0, "e4e8").outcome()).isEqualTo(MoveOutcome.NOT_FOUND);
            assertThat(imports.showSolution("other-id", id, 1)).isEmpty();
            assertThat(imports.markSeen("other-id", id, 2)).isFalse();
            assertThat(imports.restart("other-id", id)).isFalse();
            assertThat(imports.delete("other-id", id)).isEqualTo(DeleteOutcome.NOT_FOUND);
            assertThat(progress(imports, id)).containsOnlyNulls();
        }
    }

    @Test
    void deletingAnImportOrItsLastGameLeavesNothingBehind() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            GameDeletion deletion = application.getBean(GameDeletion.class);
            long whole = create(imports, "Whole", GAME + EXERCISE);
            GameRef game = ref(imports.detail(OWNER, whole).orElseThrow().games().getFirst());
            storePuzzles(application, game);
            assertThat(imports.delete(OWNER, whole)).isEqualTo(DeleteOutcome.DELETED);

            long mixed = create(imports, "Mixed", GAME + FEN);
            assertThat(deletion.delete(OWNER, ref(imports.detail(OWNER, mixed).orElseThrow().games().getFirst())))
                    .isEqualTo(GameDeletion.DeleteOutcome.DELETED);
            assertThat(imports.detail(OWNER, mixed).orElseThrow().games()).isEmpty();
            long single = create(imports, "Single", GAME);
            deletion.delete(OWNER, ref(imports.detail(OWNER, single).orElseThrow().games().getFirst()));
            assertThat(imports.detail(OWNER, single)).isEmpty();

            // Settings lists deleted games to restore; an import is pasted again instead.
            assertThat(deletion.deleted(OWNER, 0, 10).total()).isZero();
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            for (String table : List.of("game_review_game", "training_own_puzzle", "training_import_game")) {
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class)).as(table).isZero();
            }
        }
    }

    @Test
    void whatCannotBeStoredIsRefusedAndStoresNothing() {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            assertThat(imports.create(OWNER, "Nothing", "no chess here").outcome()).isEqualTo(CreateOutcome.EMPTY);
            assertThat(imports.create(OWNER, "Too many", FEN.repeat(Imports.MAX_ENTRIES + 1)).outcome())
                    .isEqualTo(CreateOutcome.TOO_MANY);
            for (String title : new String[] {null, "", " padded ", "two\nlines", "x".repeat(101)}) {
                assertThatThrownBy(() -> imports.create(OWNER, title, FEN)).isInstanceOf(IllegalArgumentException.class);
            }
            assertThatThrownBy(() -> imports.preview("x".repeat(Imports.MAX_TEXT + 1)))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(imports.list(OWNER)).isEmpty();

            for (int index = 0; index < Imports.MAX_IMPORTS; index++) {
                create(imports, "Import " + index, FEN);
            }
            assertThat(imports.create(OWNER, "One more", FEN).outcome()).isEqualTo(CreateOutcome.FULL);
        }
    }

    private static long create(Imports imports, String title, String text) {
        Imports.CreateResult result = imports.create(OWNER, title, text);
        assertThat(result.outcome()).isEqualTo(CreateOutcome.CREATED);
        return result.importId();
    }

    private static List<Progress> progress(Imports imports, long id) {
        return imports.detail(OWNER, id).orElseThrow().positions().stream().map(Imports.Position::progress).toList();
    }

    private static GameRef ref(Imports.Game game) {
        return new GameRef(GameRef.Source.IMPORT, game.gameId());
    }

    private static GameCatalogQuery everyGame() {
        return new GameCatalogQuery(0, 50, null, null, null, null, null, null, null, null, null,
                GameCatalogQuery.Sort.NEWEST, null);
    }

    private static void assertNoOwnPuzzles(OwnPuzzleTraining training) {
        OwnPuzzleTraining.Overview overview = training.overview(OWNER);
        assertThat(overview.newPuzzles()).isZero();
        assertThat(overview.discarded()).isZero();
        assertThat(overview.groups().total()).isZero();
        assertThat(overview.lists()).allMatch(count -> count.puzzles() == 0);
        assertThat(training.newPuzzles(OWNER, OwnPuzzleTraining.Site.ALL, 0, 20).total()).isZero();
        assertThat(training.startNext(OWNER, OwnPuzzleTraining.Site.ALL, OwnPuzzleTraining.NewOrder.NEWEST)).isEmpty();
    }

    /** Two of White's moves as puzzles, as an analysis would store them. */
    private static void storePuzzles(ConfigurableApplicationContext application, GameRef game) {
        String afterE5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
        assertThat(application.getBean(OwnPuzzles.class).create(OWNER, List.of(
                puzzle(game, 1, START, "d2d4"), puzzle(game, 3, afterE5, "f1c4")))).isEqualTo(2);
    }

    private static OwnPuzzles.NewOwnPuzzle puzzle(GameRef game, int ply, String fen, String best) {
        return new OwnPuzzles.NewOwnPuzzle(game.source().value(), game.id(), ply, 1, fen, null, null, List.of(best),
                "mistake", "opening", null, null, Instant.parse("2026-12-25T10:00:00Z"), List.of());
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
