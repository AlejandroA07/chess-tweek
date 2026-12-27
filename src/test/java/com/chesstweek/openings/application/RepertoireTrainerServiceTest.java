package com.chesstweek.openings.application;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.random.RandomGenerator;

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
import com.chesstweek.openings.api.RepertoireTrainer.Drill;
import com.chesstweek.openings.api.RepertoireTrainer.EngineStatus;
import com.chesstweek.openings.api.RepertoireTrainer.Problem;
import com.chesstweek.openings.api.RepertoireTrainer.Search;
import com.chesstweek.openings.api.RepertoireTrainer.Stage;
import com.chesstweek.openings.api.RepertoireTrainer.TrainerException;
import com.chesstweek.openings.api.RepertoireTrainer;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.RepertoireStore;
import com.chesstweek.openings.application.RepertoireTrainerStore;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RepertoireTrainerServiceTest {

    @TempDir
    Path directory;

    private ConfigurableApplicationContext application;
    private FakeExplorer explorer;
    private FakeEngine engine;
    private MovableClock clock;
    private RepertoireTrainerService trainer;
    private RepertoireService repertoires;
    private long london;

    @BeforeEach
    void start() {
        application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")), "--logging.level.root=OFF");
        explorer = new FakeExplorer();
        engine = new FakeEngine();
        clock = new MovableClock(Instant.parse("2026-12-06T10:00:00Z"));
        OpeningNotes notes = application.getBean(OpeningNotes.class);
        RepertoireStore store = application.getBean(RepertoireStore.class);
        repertoires = new RepertoireService(store, notes, explorer, clock);
        trainer = new RepertoireTrainerService(
                store, application.getBean(RepertoireTrainerStore.class), notes, explorer, clock, new FirstChoice());
        london = london();
        // Every reply below is played 1,000 times or more (the default target), so lines go on.
        explorer.answer("d4", 100_000, Map.of("d7d5", 50_000L, "g8f6", 30_000L, "e7e6", 20_000L));
        explorer.answer("d4 d5 Bf4", 40_000, Map.of("g8f6", 25_000L, "c7c5", 15_000L));
        explorer.answer("d4 Nf6 Bf4", 30_000, Map.of("d7d5", 20_000L, "e7e6", 10_000L));
        engine.best("d4 d5 Bf4 Nf6", "e2e3", 30);
        engine.best("d4 Nf6 Bf4 d5", "e2e3", 30);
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

    @AfterEach
    void stop() {
        application.close();
    }

    @Test
    void playsTheFixedMovesThenSavesStockfishsBestAndTheMostPlayedReplies() {
        Drill drill = trainer.start("owner", london, "token", engine);

        // 1.d4 is the London's first fixed move, already in the repertoire.
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);
        assertThat(drill.line()).isEmpty();
        assertThat(drill.repertoireName()).isEqualTo("London System");

        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        // The first choice of the weighted pick is the most played reply, 1...d5; 2.Bf4 is fixed.
        assertThat(drill.feedback().right()).isTrue();
        assertThat(drill.feedback().reply().san()).isEqualTo("d5");
        assertThat(drill.line()).containsExactly("d2d4", "d7d5");

        drill = trainer.answer("owner", drill.sessionId(), "c1f4", "token", engine);
        assertThat(drill.line()).containsExactly("d2d4", "d7d5", "c1f4", "g8f6");
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);

        // 3.e3 is Stockfish's best, saved the first time the position comes up.
        drill = trainer.answer("owner", drill.sessionId(), "e2e3", "token", engine);
        assertThat(engine.searched).contains(position("d4 d5 Bf4 Nf6").key());
        var saved = repertoires.detail("owner", london).orElseThrow().moves();
        assertThat(saved).extracting(Repertoires.Move::san).contains("e3");
        assertThat(explorer.tokens).containsOnly("token");
    }

    @Test
    void withoutLichessTrainsTheStoredLinesAndNeverAsksTheExplorer() {
        // A session with Lichess stores the most played replies 1...d5 and 2...Nf6.
        Drill drill = trainer.start("owner", london, "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", "token", engine);
        int askedWithLichess = explorer.tokens.size();

        // Owner decision 21: without Lichess the other side plays only what the repertoire holds.
        drill = trainer.start("owner", london, null, engine);
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", null, engine);
        assertThat(drill.feedback().right()).isTrue();
        assertThat(drill.feedback().reply().san()).isEqualTo("d5");
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", null, engine);
        assertThat(drill.line()).containsExactly("d2d4", "d7d5", "c1f4", "g8f6");
        assertThat(explorer.tokens).hasSize(askedWithLichess);
    }

    @Test
    void withoutLichessALineWithNoStoredReplyEnds() {
        // The London starts with 1.d4 d5 2.Bf4 and 1.d4 Nf6 2.Bf4, so after 2.Bf4 nothing is stored.
        Drill drill = trainer.start("owner", london, null, engine);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", null, engine);
        assertThat(drill.feedback().reply().san()).isEqualTo("d5");
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", null, engine);

        assertThat(drill.feedback().right()).isTrue();
        assertThat(drill.feedback().reply()).isNull();
        assertThat(drill.problem()).isNull();
        // The stored line has ended. The first choice always replays it, and every position on it was
        // already answered right, so the session ends instead of waiting for Lichess.
        assertThat(drill.stage()).isEqualTo(Stage.FINISHED);
        assertThat(explorer.tokens).isEmpty();
    }

    @Test
    void picksAmongTheFiveMostPlayedRepliesByHowOftenEachIsPlayed() {
        var weights = new LinkedHashMap<String, Long>();
        for (String uci : List.of("d7d5", "g8f6", "e7e6", "c7c5", "g7g6", "f7f5", "b7b6")) {
            weights.put(uci, 10_000L);
        }
        explorer.answer("d4", 70_000, weights);
        var picks = new java.util.HashSet<String>();
        for (long value = 0; value < 50_000; value += 9_999) {
            long chosen = value;
            var service = new RepertoireTrainerService(
                    application.getBean(RepertoireStore.class), application.getBean(RepertoireTrainerStore.class),
                    application.getBean(OpeningNotes.class), explorer, clock, new Fixed(chosen));
            Drill drill = service.start("owner", london, "token", engine);
            drill = service.answer("owner", drill.sessionId(), "d2d4", "token", engine);
            picks.add(drill.line().get(1));
        }
        // Only the first five replies by games are ever played.
        assertThat(picks).isSubsetOf("d7d5", "g8f6", "e7e6", "c7c5", "g7g6").hasSizeGreaterThan(1);
    }

    @Test
    void aMistakeShowsTheRightMoveAndItsScoresThenAsksForItAndComesBack() {
        engine.best("d4 d5", "c1f4", 25);
        engine.score("d4 d5 Nf3", -120);
        application.getBean(OpeningNotes.class).save("owner", position("d4 d5 Bf4"), "The bishop comes out first.");
        Drill drill = trainer.start("owner", london, "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);

        drill = trainer.answer("owner", drill.sessionId(), "g1f3", "token", engine);

        assertThat(drill.stage()).isEqualTo(Stage.REPLAY);
        assertThat(drill.feedback().right()).isFalse();
        assertThat(drill.feedback().expected().san()).isEqualTo("Bf4");
        assertThat(drill.feedback().played().san()).isEqualTo("Nf3");
        assertThat(drill.feedback().expectedScore().centipawns()).isEqualTo(25);
        assertThat(drill.feedback().playedScore().centipawns()).isEqualTo(-120);
        assertThat(drill.feedback().note()).isEqualTo("The bishop comes out first.");
        assertThat(drill.feedback().betterMove()).isNull();
        assertThat(drill.answered()).isEqualTo(2);

        // A wrong replay is refused without counting; the right move goes on.
        assertThat(trainer.answer("owner", drill.sessionId(), "g1f3", "token", engine).stage()).isEqualTo(Stage.REPLAY);
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", "token", engine);
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);
        assertThat(drill.answered()).isEqualTo(2);

        var progress = application.getBean(RepertoireTrainerStore.class)
                .progress("owner", london, position("d4 d5").key()).orElseThrow();
        assertThat(progress.wrongTotal()).isEqualTo(1);
        assertThat(progress.streak()).isZero();
        assertThat(progress.dueAt()).isEqualTo(clock.instant().plus(Duration.ofDays(1)));

        // Three answers later, the position comes back in the same session.
        explorer.answer("d4 d5 Bf4 Nf6 e3", 500, Map.of());
        drill = trainer.answer("owner", drill.sessionId(), "e2e3", "token", engine);
        // The line ended (fewer games than the target): a new line starts, with 1.d4 played on.
        assertThat(drill.newLine()).isTrue();
        assertThat(drill.line()).containsExactly("d2d4", "d7d5");
        assertThat(drill.fen()).isEqualTo(position("d4 d5").fen());
    }

    @Test
    void offersStockfishsBetterMoveAndReplacesTheSavedOneWhenAccepted() {
        engine.best("d4 d5", "c2c4", 60);
        engine.score("d4 d5 Bf4", 10);
        engine.score("d4 d5 Nc3", -40);
        Drill drill = trainer.start("owner", london, "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "b1c3", "token", engine);

        assertThat(drill.feedback().betterMove().san()).isEqualTo("c4");
        assertThat(drill.feedback().betterScore().centipawns()).isEqualTo(60);
        assertThatThrownBy(() -> trainer.acceptBetterMove("owner", london, "e2e4"))
                .isInstanceOf(TrainerException.class);

        drill = trainer.acceptBetterMove("owner", drill.sessionId(), "c2c4");

        assertThat(drill.stage()).isEqualTo(Stage.REPLAY);
        var moves = repertoires.detail("owner", london).orElseThrow().moves();
        assertThat(moves.stream().filter(move -> move.fromFen().equals(position("d4 d5").fen())).map(Repertoires.Move::san))
                .containsExactly("c4");
        assertThat(application.getBean(RepertoireTrainerStore.class).progress("owner", london, position("d4 d5").key()))
                .isEmpty();
        assertThat(trainer.answer("owner", drill.sessionId(), "c2c4", "token", engine).feedback().right()).isTrue();
    }

    @Test
    void learnsAPositionAfterFiveRightAnswersOnDifferentDays() {
        var store = application.getBean(RepertoireTrainerStore.class);
        for (int day = 0; day < 5; day++) {
            Drill drill = trainer.start("owner", london, "token", engine);
            trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
            // A second right answer the same day does not count twice.
            Drill again = trainer.start("owner", london, "token", engine);
            trainer.answer("owner", again.sessionId(), "d2d4", "token", engine);
            assertThat(store.progress("owner", london, position("").key()).orElseThrow().streak()).isEqualTo(day + 1);
            clock.advance(Duration.ofDays(1));
        }
        assertThat(store.countLearned("owner", london, RepertoireTrainer.LEARNED_STREAK)).isEqualTo(1);

        Drill drill = trainer.start("owner", london, "token", engine);
        trainer.answer("owner", drill.sessionId(), "e2e4", "token", engine);
        assertThat(store.countLearned("owner", london, RepertoireTrainer.LEARNED_STREAK)).isZero();
    }

    @Test
    void endsAfterTwentyAnswersWithASummary() {
        // Every line is short: after 1.d4 and the reply, 2.Bf4 reaches a rare position.
        explorer.answer("d4 d5 Bf4", 10, Map.of());
        explorer.answer("d4 Nf6 Bf4", 10, Map.of());
        explorer.answer("d4 e6 Bf4", 10, Map.of());
        var replies = new FixedSequence();
        var service = new RepertoireTrainerService(
                application.getBean(RepertoireStore.class), application.getBean(RepertoireTrainerStore.class),
                application.getBean(OpeningNotes.class), explorer, clock, replies);
        Drill drill = service.start("owner", london, "token", engine);
        int guard = 0;
        while (drill.stage() != Stage.FINISHED && guard++ < 60) {
            String uci = drill.line().isEmpty() ? "d2d4" : "c1f4";
            drill = service.answer("owner", drill.sessionId(), uci, "token", engine);
        }

        assertThat(drill.stage()).isEqualTo(Stage.FINISHED);
        long sessionId = drill.sessionId();
        var summary = service.summary("owner", sessionId).orElseThrow();
        assertThat(summary.finished()).isTrue();
        assertThat(summary.answered()).isLessThanOrEqualTo(RepertoireTrainer.SESSION_MOVES);
        assertThat(summary.rightFirst()).isEqualTo(summary.answered());
        assertThat(summary.known()).isEqualTo(4);
        assertThatThrownBy(() -> service.answer("owner", sessionId, "d2d4", "token", engine))
                .isInstanceOf(TrainerException.class);
    }

    @Test
    void waitsWhenStockfishOrLichessCannotAnswerAndGoesOnWhenThey() {
        Drill drill = trainer.start("owner", london, "token", engine);
        explorer.rateLimited = true;
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        assertThat(drill.stage()).isEqualTo(Stage.PENDING);
        assertThat(drill.problem()).isEqualTo(Problem.LICHESS_RATE_LIMITED);
        assertThat(drill.retryAfterSeconds()).isEqualTo(60L);

        explorer.rateLimited = false;
        drill = trainer.proceed("owner", drill.sessionId(), "token", engine);
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", "token", engine);

        // The move after 2...Nf6 was found and saved before Stockfish became busy, so a right
        // answer there needs no engine.
        engine.busy = true;
        assertThat(drill.stage()).isEqualTo(Stage.YOUR_MOVE);
        drill = trainer.answer("owner", drill.sessionId(), "e2e3", "token", engine);
        assertThat(drill.answered()).isEqualTo(3);
    }

    @Test
    void waitsForStockfishWhenItIsBusy() {
        engine.busy = true;
        Drill drill = trainer.start("owner", london, "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        drill = trainer.answer("owner", drill.sessionId(), "c1f4", "token", engine);
        assertThat(drill.stage()).isEqualTo(Stage.PENDING);
        assertThat(drill.problem()).isEqualTo(Problem.ENGINE_BUSY);
        long sessionId = drill.sessionId();
        assertThatThrownBy(() -> trainer.answer("owner", sessionId, "e2e3", "token", engine))
                .isInstanceOf(TrainerException.class);

        engine.busy = false;
        Drill ready = trainer.proceed("owner", sessionId, "token", engine);
        assertThat(ready.stage()).isEqualTo(Stage.YOUR_MOVE);
        assertThat(ready.line()).hasSize(4);
    }

    @Test
    void keepsSessionsToTheirAccountAndForgetsThemWithTheRepertoire() {
        Drill drill = trainer.start("owner", london, "token", engine);
        assertThat(trainer.current("someone-else", drill.sessionId())).isEmpty();
        assertThatThrownBy(() -> trainer.answer("someone-else", drill.sessionId(), "d2d4", "token", engine))
                .isInstanceOf(TrainerException.class);
        assertThatThrownBy(() -> trainer.start("someone-else", london, "token", engine))
                .isInstanceOf(TrainerException.class);

        trainer.answer("owner", drill.sessionId(), "d2d4", "token", engine);
        repertoires.delete("owner", london);
        assertThat(trainer.current("owner", drill.sessionId())).isEmpty();
        assertThat(application.getBean(RepertoireTrainerStore.class).countKnown("owner", london)).isZero();
    }

    private static ExplorerPosition position(String moves) {
        var game = new ChessGame();
        if (!moves.isEmpty()) {
            game.playMoves(NotationType.SAN, moves);
        }
        return ExplorerPosition.of(game);
    }

    /** The weighted pick's lowest value: the most played reply. */
    private static final class FirstChoice implements RandomGenerator {
        @Override
        public long nextLong() {
            return 0;
        }

        @Override
        public long nextLong(long bound) {
            return 0;
        }
    }

    private record Fixed(long value) implements RandomGenerator {
        @Override
        public long nextLong() {
            return value;
        }

        @Override
        public long nextLong(long bound) {
            return value % bound;
        }
    }

    /** Spreads the picks over the replies, so lines differ. */
    private static final class FixedSequence implements RandomGenerator {
        private long next;

        @Override
        public long nextLong() {
            return next;
        }

        @Override
        public long nextLong(long bound) {
            next += 37_003;
            return next % bound;
        }
    }

    private static final class MovableClock extends Clock {
        private Instant now;

        MovableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    private static final class FakeEngine implements RepertoireTrainer.Engine {
        private final Map<String, Search> best = new HashMap<>();
        private final List<String> searched = new ArrayList<>();
        private boolean busy;

        void best(String moves, String uci, int whiteCentipawns) {
            best.put(position(moves).key(), new Search(EngineStatus.READY, uci, whiteCentipawns, null));
        }

        /** The score of a position (its best move does not matter here). */
        void score(String moves, int whiteCentipawns) {
            ExplorerPosition position = position(moves);
            var game = new ChessGame(position.fen());
            String any = game.getNotation(NotationType.UCI, game.getLegalMoves().iterator().next());
            best.put(position.key(), new Search(EngineStatus.READY, any, whiteCentipawns, null));
        }

        @Override
        public Search best(ExplorerPosition position, boolean deep) {
            if (busy) {
                return Search.failed(EngineStatus.ENGINE_BUSY);
            }
            searched.add(position.key());
            Search known = best.get(position.key());
            if (known != null) {
                return known;
            }
            var game = new ChessGame(position.fen());
            String any = game.getNotation(NotationType.UCI, game.getLegalMoves().iterator().next());
            return new Search(EngineStatus.READY, any, 0, null);
        }
    }

    private static final class FakeExplorer implements OpeningExplorer {
        private final Map<String, Statistics> answers = new HashMap<>();
        private final List<String> tokens = new ArrayList<>();
        private boolean rateLimited;

        void answer(String moves, long games, Map<String, Long> replies) {
            var next = new ArrayList<NextMove>();
            replies.forEach((uci, count) -> next.add(new NextMove(uci, uci, null, new Results(count, 0, 0), null)));
            answers.put(position(moves).key(), new Statistics(
                    null, new Results(games, 0, 0), next, List.of(), Instant.parse("2026-12-05T12:00:00Z"), false));
        }

        @Override
        public Answer masters(ExplorerPosition position) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Answer lichess(String accessToken, ExplorerPosition position, Set<Speed> speeds, Set<RatingGroup> ratings) {
            tokens.add(accessToken);
            if (rateLimited) {
                return Answer.failed(Answer.Status.RATE_LIMITED, 60L);
            }
            Statistics statistics = answers.get(position.key());
            return Answer.success(statistics == null
                    ? new Statistics(null, new Results(0, 0, 0), List.of(), List.of(), Instant.EPOCH, false)
                    : statistics);
        }

        @Override
        public GameAnswer mastersGame(String gameId) {
            throw new UnsupportedOperationException();
        }
    }
}
