package com.chesstweek.openings.application;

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
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.openings.api.Repertoires.RepertoireException;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.RepertoireStore;
import com.chesstweek.shared.chess.ExplorerPosition;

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
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")), "--logging.level.root=OFF");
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
    void startsWithoutRepertoiresAndKeepsAccountsApart() {
        assertThat(repertoires.list("owner")).isEmpty();

        long id = london();
        long black = repertoires.create("owner", title("Sicilian"), Repertoires.Color.BLACK, List.of("e2e4"), List.of()).summary().id();
        var list = repertoires.list("owner");
        assertThat(list).extracting(Repertoires.Summary::name).containsExactly("London System", "Sicilian");
        assertThat(list.get(0).startSan()).isEmpty();
        assertThat(list.get(0).moveCount()).isEqualTo(5);
        assertThat(list.get(1).color()).isEqualTo(Repertoires.Color.BLACK);
        assertThat(list.get(1).startSan()).containsExactly("e4");

        var detail = repertoires.detail("owner", id).orElseThrow();
        assertThat(detail.moves()).extracting(Repertoires.Move::san).containsExactly("d4", "d5", "Bf4", "Nf6", "Bf4");
        assertThat(detail.moves().getFirst().ownerMove()).isTrue();
        assertThat(detail.moves().get(1).ownerMove()).isFalse();

        assertThat(repertoires.list("someone-else")).isEmpty();
        assertThat(repertoires.detail("someone-else", id)).isEmpty();
        assertThat(repertoires.exportPgn("someone-else", id)).isEmpty();
        assertThatThrownBy(() -> repertoires.coverage("someone-else", id, "token"))
                .isInstanceOf(RepertoireException.class);

        repertoires.delete("owner", id);
        repertoires.delete("owner", black);
        assertThat(repertoires.list("owner")).isEmpty();
    }

    @Test
    void reportsGapsAtTheTargetCountsTranspositionsAndStopsWhenLichessSlowsDown() {
        long id = repertoires.create("owner", title("Test"), Repertoires.Color.WHITE, List.of(), List.of()).summary().id();
        prepare(id, "", "d2d4");
        prepare(id, "d4", "d7d5");
        prepare(id, "d4 d5", "g1f3");
        prepare(id, "d4 d5 Nf3", "g8f6");
        prepare(id, "d4", "g8f6");
        prepare(id, "d4 Nf6", "g1f3");
        repertoires.update("owner", id, title("Test"), 1_000);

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
        // Each gap names the move it comes after, for "after 3… Nf6" rather than "after 4 moves".
        assertThat(coverage.gaps().get(0).afterSan()).isEqualTo("d4");
        assertThat(coverage.gaps().get(2).afterSan()).isEqualTo("Nf6");
        assertThat(coverage.coveredPercent()).isEqualTo(71);
        assertThat(explorer.tokens).containsOnly("token");

        explorer.rateLimitAfter = 2;
        explorer.calls = 0;
        var limited = repertoires.coverage("owner", id, "token");
        assertThat(limited.stop()).isEqualTo(Repertoires.CoverageStop.RATE_LIMITED);
        assertThat(limited.retryAfterSeconds()).isEqualTo(60);
        assertThat(limited.checkedPositions()).isEqualTo(3);
    }

    @Test
    void countsRepliesIntoOnePositionAsOneGapAndReportsRepliesLichessLeavesOut() {
        long id = repertoires.create("owner", title("Test"), Repertoires.Color.WHITE, List.of(), List.of()).summary().id();
        prepare(id, "", "d2d4");
        prepare(id, "d4", "d7d5");
        prepare(id, "d4 d5", "g1f3");
        prepare(id, "d4", "g8f6");
        prepare(id, "d4 Nf6", "g1f3");

        explorer.answer("", 100_000, Map.of("d2d4", 100_000L));
        explorer.answer("d4", 100_000, Map.of("d7d5", 50_000L, "g8f6", 50_000L));
        explorer.answer("d4 d5", 50_000, Map.of("g1f3", 50_000L));
        explorer.answer("d4 Nf6", 50_000, Map.of("g1f3", 50_000L));
        // Neither 2...Nf6 nor 2...d5 is prepared, and both reach the same position.
        explorer.answer("d4 d5 Nf3", 50_000, Map.of("g8f6", 20_000L));
        var replies = new HashMap<String, Long>();
        for (String uci : List.of("d7d5", "e7e6", "g7g6", "c7c5", "b7b6", "d7d6", "c7c6", "e7e5", "b7b5", "a7a6", "h7h6", "g7g5")) {
            replies.put(uci, uci.equals("d7d5") ? 10_000L : 2_000L);
        }
        // Lichess lists 12 replies, the least played still above the target, and 8,000 games it leaves out.
        explorer.answer("d4 Nf6 Nf3", 40_000, replies);

        var coverage = repertoires.coverage("owner", id, "token");

        var intoOnePosition = coverage.gaps().stream()
                .filter(gap -> gap.kind() == Repertoires.GapKind.REPLY && gap.games() == 30_000L)
                .toList();
        assertThat(intoOnePosition).hasSize(1);
        assertThat(coverage.gaps()).filteredOn(gap -> gap.kind() == Repertoires.GapKind.UNLISTED)
                .singleElement()
                .satisfies(gap -> {
                    assertThat(gap.games()).isEqualTo(8_000L);
                    assertThat(gap.path()).containsExactly("d2d4", "g8f6", "g1f3");
                });
        assertThat(coverage.gaps()).filteredOn(gap -> gap.kind() == Repertoires.GapKind.REPLY)
                .extracting(Repertoires.Gap::games)
                .containsExactlyInAnyOrder(30_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L, 2_000L);
    }

    @Test
    void savesTheMovesTheOwnerPlaysUnderTheOpeningsNameAndTheirOwnSubname() {
        var blitz = new Repertoires.Title("Caro-Kann Defense", " for blitz ", "Play fast.");
        var created = repertoires.create("owner", blitz, Repertoires.Color.BLACK, List.of("e2e4"), List.of("c7c6", "d2d4"));
        long id = created.summary().id();
        assertThat(created.summary().label()).isEqualTo("Caro-Kann Defense (for blitz)");
        assertThat(created.summary().note()).isEqualTo("Play fast.");
        assertThat(sans(created)).containsExactly("c6", "d4");

        // The same opening again needs another subname.
        assertThatThrownBy(() -> repertoires.create("owner", blitz, Repertoires.Color.BLACK, List.of(), List.of("e2e4")))
                .isInstanceOf(RepertoireException.class).hasMessage("NAME_TAKEN");
        repertoires.create("owner", title("Caro-Kann Defense"), Repertoires.Color.BLACK, List.of(), List.of("e2e4"));

        assertThat(sans(repertoires.addLine("owner", id, List.of("c7c6", "d2d4", "d7d5", "b1c3"), false)))
                .containsExactly("c6", "d4", "d5", "Nc3");
        assertThat(sans(repertoires.addLine("owner", id, List.of("c7c6", "d2d4", "d7d5", "e4e5", "c8f5"), false)))
                .containsExactly("c6", "d4", "d5", "Nc3", "e5", "Bf5");

        // One move of your own per position: another one replaces it only when asked, with what only it led to.
        var other = List.of("c7c6", "d2d4", "g7g6");
        assertThatThrownBy(() -> repertoires.addLine("owner", id, other, false))
                .isInstanceOf(RepertoireException.class).hasMessage("MOVE_CONFLICT");
        assertThat(sans(repertoires.detail("owner", id).orElseThrow())).contains("d5").doesNotContain("g6");
        assertThat(sans(repertoires.addLine("owner", id, other, true))).containsExactly("c6", "d4", "g6");
        assertThat(application.getBean(RepertoireStore.class).moveCount("owner", id)).isEqualTo(3);

        assertThatThrownBy(() -> repertoires.addLine("owner", id, List.of("c7c5", "e4e6"), true))
                .isInstanceOf(RepertoireException.class).hasMessage("ILLEGAL_MOVE");
        assertThatThrownBy(() -> repertoires.addLine("someone-else", id, other, true))
                .isInstanceOf(RepertoireException.class).hasMessage("NOT_FOUND");
        assertThatThrownBy(() -> repertoires.removeMove("someone-else", id, other))
                .isInstanceOf(RepertoireException.class).hasMessage("NOT_FOUND");
    }

    @Test
    void deletesAMoveWithTheMovesOnlyItLedTo() {
        long id = repertoires.create("owner", title("Test"), Repertoires.Color.WHITE, List.of(),
                List.of("d2d4", "d7d5", "g1f3", "g8f6", "c2c4")).summary().id();
        // 1.d4 Nf6 2.Nf3 d5 reaches the position before 3.c4 by another move order.
        repertoires.addLine("owner", id, List.of("d2d4", "g8f6", "g1f3", "d7d5"), false);

        assertThat(sans(repertoires.removeMove("owner", id, List.of("d2d4", "d7d5"))))
                .containsExactly("d4", "Nf6", "Nf3", "d5", "c4");
        // A move that is not saved changes nothing.
        assertThat(sans(repertoires.removeMove("owner", id, List.of("d2d4", "e7e6")))).hasSize(5);
        assertThat(sans(repertoires.removeMove("owner", id, List.of("d2d4")))).isEmpty();
        assertThat(application.getBean(RepertoireStore.class).moveCount("owner", id)).isZero();
    }

    private static List<String> sans(Repertoires.Detail detail) {
        return detail.moves().stream().map(Repertoires.Move::san).toList();
    }

    @Test
    void numbersAPositionFromThePathThatReachesIt() {
        var parent = ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1").orElseThrow();
        // Stored from a longer move order, with move number 9.
        var stored = new RepertoireStore.StoredMove(parent.key(), "d7d5", "d5",
                position("d4 d5").key(), "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 9", 0);

        assertThat(RepertoireGraph.after(parent, stored).fen())
                .isEqualTo("rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2");
        assertThat(RepertoireGraph.after(parent, stored).key()).isEqualTo(position("d4 d5").key());
    }

    @Test
    void exportsTheTreeWithNotesAndPathMoveNumbers() {
        long id = london();
        notes.save("owner", position("d4 Nf6"), "Bf4 again");

        String pgn = repertoires.exportPgn("owner", id).orElseThrow();

        assertThat(pgn).startsWith("[Event \"London System\"]")
                .contains("[White \"Repertoire\"]")
                .contains("1. d4 d5 (1... Nf6 {Bf4 again} 2. Bf4")
                .endsWith(") 2. Bf4 *\n");
    }

    private static Repertoires.Title title(String name) {
        return new Repertoires.Title(name, "", "");
    }

    /** The London System with its fixed moves 1.d4 and 2.Bf4, and those moves after 1...d5 and 1...Nf6. */
    private long london() {
        var store = application.getBean(RepertoireStore.class);
        Instant now = Instant.parse("2026-12-05T12:00:00Z");
        long id = store.create("owner", new Repertoires.Title("London System", "", ""), Repertoires.Color.WHITE, "", "d4,Bf4",
                Repertoires.DEFAULT_TARGET, List.of(), now);
        int ordinal = 0;
        for (List<String> move : List.of(List.of("", "d2d4"), List.of("d4", "d7d5"), List.of("d4 d5", "c1f4"),
                List.of("d4", "g8f6"), List.of("d4 Nf6", "c1f4"))) {
            ExplorerPosition from = position(move.getFirst());
            var step = com.chesstweek.shared.chess.ExplorerLine.play(from, List.of(move.getLast())).orElseThrow().steps().getFirst();
            store.addMoves("owner", id, List.of(new RepertoireStore.StoredMove(
                    from.key(), step.uci(), step.san(), step.position().key(), step.position().fen(), ordinal++)), now);
        }
        return id;
    }

    /** Stores a move as the trainer will, from the position after {@code moves} (SAN from the start). */
    private void prepare(long id, String moves, String uci) {
        ExplorerPosition from = position(moves);
        var line = com.chesstweek.shared.chess.ExplorerLine.play(from, List.of(uci)).orElseThrow();
        var step = line.steps().getFirst();
        var store = application.getBean(RepertoireStore.class);
        int ordinal = store.moveCount("owner", id);
        store.addMoves("owner", id, List.of(new RepertoireStore.StoredMove(
                from.key(), step.uci(), step.san(), step.position().key(), step.position().fen(), ordinal)),
                Instant.parse("2026-12-05T12:00:00Z"));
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
        public Answer masters(ExplorerPosition position) {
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
        public GameAnswer mastersGame(String gameId) {
            throw new UnsupportedOperationException();
        }
    }
}
