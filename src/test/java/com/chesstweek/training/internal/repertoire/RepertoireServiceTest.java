package com.chesstweek.training.internal.repertoire;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.notation.NotationType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;
import com.chesstweek.training.OpeningNotes;
import com.chesstweek.training.Repertoires;
import com.chesstweek.training.Repertoires.RepertoireException;
import com.chesstweek.training.internal.persistence.RepertoireStore;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RepertoireServiceTest {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    @TempDir
    Path directory;

    private ConfigurableApplicationContext application;
    private FakeExplorer explorer;
    private OpeningNotes notes;
    private RepertoireService repertoires;

    @BeforeEach
    void start() {
        application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + directory.resolve("runtime/chess-tweek.db"), "--logging.level.root=OFF");
        explorer = new FakeExplorer();
        notes = application.getBean(OpeningNotes.class);
        repertoires = new RepertoireService(
                application.getBean(RepertoireStore.class),
                notes,
                explorer,
                Clock.fixed(Instant.parse("2026-12-05T12:00:00Z"), ZoneOffset.UTC));
    }

    @AfterEach
    void stop() {
        application.close();
    }

    @Test
    void createsTheLondonAndCaroKannRepertoiresOnceAndKeepsAccountsApart() {
        var list = repertoires.list("owner");

        assertThat(list).extracting(Repertoires.Summary::name).containsExactly("London System", "Caro-Kann Defense");
        assertThat(list.get(0).color()).isEqualTo(Repertoires.Color.WHITE);
        assertThat(list.get(0).startSan()).isEmpty();
        assertThat(list.get(1).color()).isEqualTo(Repertoires.Color.BLACK);
        assertThat(list.get(1).startSan()).containsExactly("e4");
        assertThat(list.get(1).moveCount()).isEqualTo(5);

        var london = repertoires.detail("owner", list.get(0).id()).orElseThrow();
        assertThat(london.moves()).extracting(Repertoires.Move::san).containsExactly("d4", "d5", "Bf4", "Nf6", "Bf4");
        assertThat(london.moves().getFirst().ownerMove()).isTrue();
        assertThat(london.moves().get(1).ownerMove()).isFalse();

        repertoires.delete("owner", list.get(0).id());
        repertoires.delete("owner", list.get(1).id());
        assertThat(repertoires.list("owner")).isEmpty();

        assertThat(repertoires.detail("someone-else", list.get(1).id())).isEmpty();
        assertThatThrownBy(() -> repertoires.addMove("someone-else", list.get(1).id(), START, "e2e4"))
                .isInstanceOf(RepertoireException.class);
        assertThat(repertoires.list("someone-else")).hasSize(2);
    }

    @Test
    void addsMovesOnlyFromPreparedPositionsWithOnePreparedMovePerOwnTurn() {
        long id = repertoires.create("owner", "Test", Repertoires.Color.WHITE, List.of()).summary().id();

        repertoires.addMove("owner", id, START, "d2d4");
        assertThat(refusal(() -> repertoires.addMove("owner", id, START, "e2e4")))
                .isEqualTo(RepertoireException.Reason.ALREADY_PREPARED);
        assertThat(refusal(() -> repertoires.addMove("owner", id, fen("e4"), "e7e5")))
                .isEqualTo(RepertoireException.Reason.NOT_IN_REPERTOIRE);
        assertThat(refusal(() -> repertoires.addMove("owner", id, fen("d4"), "d4d5")))
                .isEqualTo(RepertoireException.Reason.ILLEGAL_MOVE);

        repertoires.addMove("owner", id, fen("d4"), "d7d5");
        var detail = repertoires.addMove("owner", id, fen("d4"), "g8f6");
        assertThat(detail.moves()).extracting(Repertoires.Move::san).containsExactly("d4", "d5", "Nf6");
        // Adding a move that is already there changes nothing.
        assertThat(repertoires.addMove("owner", id, fen("d4"), "g8f6").moves()).hasSize(3);
    }

    @Test
    void meetsTranspositionsAndRemovesEverythingAMoveAloneLeadsTo() {
        long id = repertoires.create("owner", "Test", Repertoires.Color.WHITE, List.of()).summary().id();
        repertoires.addMove("owner", id, START, "d2d4");
        repertoires.addMove("owner", id, fen("d4"), "d7d5");
        repertoires.addMove("owner", id, fen("d4 d5"), "g1f3");
        repertoires.addMove("owner", id, fen("d4 d5 Nf3"), "g8f6");
        repertoires.addMove("owner", id, fen("d4"), "g8f6");
        repertoires.addMove("owner", id, fen("d4 Nf6"), "g1f3");
        // 1.d4 Nf6 2.Nf3 d5 reaches the position after 1.d4 d5 2.Nf3 Nf6, which is prepared.
        var detail = repertoires.addMove("owner", id, fen("d4 Nf6 Nf3"), "d7d5");
        assertThat(detail.moves()).hasSize(7);
        repertoires.addMove("owner", id, fen("d4 d5 Nf3 Nf6"), "c1f4");

        detail = repertoires.removeMove("owner", id, fen("d4"), "d7d5");
        // The Bf4 position is still reached through 1...Nf6 2.Nf3 d5, so it stays.
        assertThat(detail.moves()).extracting(Repertoires.Move::san).containsExactly("d4", "Nf6", "Nf3", "d5", "Bf4");

        detail = repertoires.removeMove("owner", id, START, "d2d4");
        assertThat(detail.moves()).isEmpty();
        assertThat(application.getBean(RepertoireStore.class).moveCount("owner", id)).isZero();
    }

    @Test
    void importsSideLinesAndCommentsWithoutReplacingNotesAndRoundTripsItsExport() {
        long id = repertoires.create("owner", "Caro", Repertoires.Color.BLACK, List.of("e2e4")).summary().id();
        notes.save("owner", position("e4 c6 d4 d5"), "My own words");

        var result = repertoires.importPgn("owner", id, """
                [Event "Caro"]

                1. e4 c6 {The Caro-Kann} 2. d4 (2. Nc3 d5 {Same idea} 3. Nf3 Bg4) (2. c4 e5) 2... d5 {Imported}
                3. e5 (3. Nc3 dxe4) 3... Bf5 (3... c5) 4. Nf3 e6 *
                """);

        assertThat(result.games()).isEqualTo(1);
        assertThat(result.skippedAlternatives()).isEqualTo(1);
        // 1.e4 c6 already shows the starter note "The Caro-Kann idea", and 2...d5 the owner's note.
        assertThat(result.notesAdded()).isEqualTo(1);
        assertThat(result.notesKept()).isEqualTo(2);
        assertThat(notes.note("owner", position("e4 c6")).orElseThrow().source()).isEqualTo(OpeningNotes.Source.STARTER);
        assertThat(notes.note("owner", position("e4 c6 d4 d5")).orElseThrow().text()).isEqualTo("My own words");
        assertThat(notes.note("owner", position("e4 c6 Nc3 d5")).orElseThrow().text()).isEqualTo("Same idea");
        var detail = result.detail();
        assertThat(detail.moves()).extracting(Repertoires.Move::san)
                .containsExactly("c6", "d4", "d5", "e5", "Bf5", "Nf3", "e6", "Nc3", "dxe4", "Nc3", "d5", "Nf3", "Bg4", "c4", "e5");

        String pgn = repertoires.exportPgn("owner", id).orElseThrow();
        assertThat(pgn).startsWith("[Event \"Caro\"]").contains(
                "2. d4 (2. Nc3 d5 {Same idea} 3. Nf3", "(2. c4 e5)", "2... d5 {My own words} 3. e5", "(3. Nc3 dxe4)");

        long copy = repertoires.create("owner", "Caro copy", Repertoires.Color.BLACK, List.of("e2e4")).summary().id();
        var imported = repertoires.importPgn("owner", copy, pgn);
        assertThat(imported.added()).isEqualTo(detail.moves().size());
        assertThat(imported.detail().moves()).isEqualTo(detail.moves());
        assertThat(repertoires.exportPgn("owner", copy).orElseThrow()).isEqualTo(pgn.replace("[Event \"Caro\"]", "[Event \"Caro copy\"]"));

        assertThat(refusal(() -> repertoires.importPgn("owner", id, "not a game at all")))
                .isEqualTo(RepertoireException.Reason.UNREADABLE_PGN);
    }

    @Test
    void reportsGapsAtTheTargetCountsTranspositionsAndStopsWhenLichessSlowsDown() {
        long id = repertoires.create("owner", "Test", Repertoires.Color.WHITE, List.of()).summary().id();
        repertoires.addMove("owner", id, START, "d2d4");
        repertoires.addMove("owner", id, fen("d4"), "d7d5");
        repertoires.addMove("owner", id, fen("d4 d5"), "g1f3");
        repertoires.addMove("owner", id, fen("d4 d5 Nf3"), "g8f6");
        repertoires.addMove("owner", id, fen("d4"), "g8f6");
        repertoires.addMove("owner", id, fen("d4 Nf6"), "g1f3");
        repertoires.update("owner", id, "Test", 1_000);

        explorer.answer("", 100_000, Map.of("d2d4", 60_000L, "e2e4", 40_000L));
        explorer.answer("d4", 60_000, Map.of("d7d5", 30_000L, "g8f6", 20_000L, "e7e6", 9_000L, "b7b5", 900L));
        explorer.answer("d4 d5", 30_000, Map.of("g1f3", 30_000L));
        explorer.answer("d4 d5 Nf3", 20_000, Map.of("g8f6", 15_000L, "c8f5", 5_000L));
        explorer.answer("d4 d5 Nf3 Nf6", 15_000, Map.of());
        explorer.answer("d4 Nf6", 20_000, Map.of("g1f3", 20_000L));
        // 2...d5 transposes into the prepared 1.d4 d5 2.Nf3 Nf6.
        explorer.answer("d4 Nf6 Nf3", 19_000, Map.of("d7d5", 10_000L, "g7g6", 500L));

        var coverage = repertoires.coverage("owner", id, "token");

        assertThat(coverage.stop()).isEqualTo(Repertoires.CoverageStop.COMPLETE);
        assertThat(coverage.startGames()).isEqualTo(100_000);
        assertThat(coverage.gaps()).extracting(Repertoires.Gap::san, Repertoires.Gap::games).containsExactly(
                org.assertj.core.groups.Tuple.tuple("e6", 9_000L),
                org.assertj.core.groups.Tuple.tuple("Bf5", 5_000L),
                org.assertj.core.groups.Tuple.tuple(null, 15_000L));
        assertThat(coverage.gaps().get(0).path()).containsExactly("d2d4");
        assertThat(coverage.gaps().get(2).kind()).isEqualTo(Repertoires.GapKind.OWN_MOVE);
        assertThat(coverage.gaps().get(2).path()).containsExactly("d2d4", "d7d5", "g1f3", "g8f6");
        assertThat(coverage.coveredPercent()).isEqualTo(71);
        assertThat(explorer.tokens).containsOnly("token");

        explorer.rateLimitAfter = 2;
        explorer.calls = 0;
        var limited = repertoires.coverage("owner", id, "token");
        assertThat(limited.stop()).isEqualTo(Repertoires.CoverageStop.RATE_LIMITED);
        assertThat(limited.retryAfterSeconds()).isEqualTo(60);
        assertThat(limited.checkedPositions()).isEqualTo(3);
    }

    private static RepertoireException.Reason refusal(Runnable action) {
        try {
            action.run();
        } catch (RepertoireException exception) {
            return exception.reason();
        }
        throw new AssertionError("Expected a refusal");
    }

    private static ExplorerPosition position(String moves) {
        var game = new ChessGame();
        if (!moves.isEmpty()) {
            game.playMoves(NotationType.SAN, moves);
        }
        return ExplorerPosition.of(game);
    }

    private static String fen(String moves) {
        return position(moves).fen();
    }

    private static final class FakeExplorer implements OpeningExplorer {

        private final Map<String, Statistics> answers = new HashMap<>();
        private final List<String> tokens = new ArrayList<>();
        private int rateLimitAfter = Integer.MAX_VALUE;
        private int calls;

        void answer(String moves, long games, Map<String, Long> replies) {
            ExplorerPosition position = position(moves);
            var next = new ArrayList<NextMove>();
            replies.forEach((uci, count) -> next.add(new NextMove(uci, uci, null, new Results(count, 0, 0), null)));
            answers.put(position.key(), new Statistics(
                    null, new Results(games, 0, 0), next, List.of(), Instant.parse("2026-12-05T12:00:00Z"), false));
        }

        @Override
        public Answer masters(String accessToken, ExplorerPosition position) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Answer lichess(String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
            assertThat(speeds).containsExactly(Speed.RAPID);
            assertThat(ratings).containsExactlyInAnyOrder(RatingGroup.R1600, RatingGroup.R1800);
            tokens.add(accessToken);
            if (calls++ >= rateLimitAfter) {
                return Answer.failed(Answer.Status.RATE_LIMITED, 60L);
            }
            Statistics statistics = answers.get(position.key());
            return statistics == null
                    ? Answer.success(new Statistics(null, new Results(0, 0, 0), List.of(), List.of(), Instant.EPOCH, false))
                    : Answer.success(statistics);
        }

        @Override
        public GameAnswer mastersGame(String accessToken, String gameId) {
            throw new UnsupportedOperationException();
        }
    }
}
