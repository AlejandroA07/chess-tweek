package com.chesstweek.puzzles.application;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibrary;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.Woodpecker;
import com.chesstweek.puzzles.api.Woodpecker.Attempt;
import com.chesstweek.puzzles.api.Woodpecker.CreateOutcome;
import com.chesstweek.puzzles.api.Woodpecker.CycleEntry;
import com.chesstweek.puzzles.api.Woodpecker.Kind;
import com.chesstweek.puzzles.api.Woodpecker.KindEntry;
import com.chesstweek.puzzles.api.Woodpecker.Library;
import com.chesstweek.puzzles.api.Woodpecker.OpenOutcome;
import com.chesstweek.puzzles.api.Woodpecker.SetEntry;
import com.chesstweek.puzzles.api.Woodpecker.Status;
import com.chesstweek.puzzles.api.Woodpecker.Step;
import com.chesstweek.puzzles.api.Woodpecker.StepOutcome;
import com.chesstweek.puzzles.api.Woodpecker.ThemeResult;

import static org.assertj.core.api.Assertions.assertThat;

/** The cycles, the clock and the separation of docs/specs/woodpecker-method.md, on the real tables. */
class WoodpeckerServiceTest {

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";
    private static final Instant NOW = Instant.parse("2026-12-26T10:00:00Z");
    /** White mates with d2d8, a8d8, d1d8. */
    private static final String TWO_MOVES = "r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1";
    private static final List<String> TWO_MOVES_LINE = List.of("d2d8", "a8d8", "d1d8");
    /** Black mates with d8d1. */
    private static final String BLACK_TO_MOVE = "3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1";

    @TempDir
    Path directory;

    private ConfigurableApplicationContext application;
    private JdbcTemplate jdbc;
    private WoodpeckerService woodpecker;
    private Instant now = NOW;
    private int nextPuzzle = 1;

    // A level far above the built-in Puzzles: its Woodpecker ratings are 2750 to 2799.
    private int rating = 3010;
    private @Nullable Integer ownRating;
    private boolean waiting;
    private String version = "v1";
    private PuzzleLibraryFilter filter = PuzzleLibraryFilter.standard(new PuzzleLibraryFilter.Range(2750, 3050));

    @BeforeEach
    void start() {
        application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
        jdbc = application.getBean(JdbcTemplate.class);
        PuzzleCorpus corpus = fake(PuzzleCorpus.class, (proxy, method, arguments) -> new PuzzleCorpus.Status(
                new PuzzleCorpus.Storage(0, 0, 0, 0, 0),
                new PuzzleCorpus.StoredSnapshot(1, LocalDate.of(2026, 12, 1), "url", "checksum", version, 1, NOW),
                null, null, List.of(), null, filter, true));
        PuzzleLevel level = fake(PuzzleLevel.class, (proxy, method, arguments) -> method.getName().equals("state")
                ? new PuzzleLevel.State(true, rating, PuzzleLevel.Source.OWNER, null, waiting)
                : List.of(new PuzzleLevel.FeatureRating(PuzzleFeature.WOODPECKER, ownRating,
                        new PuzzleLibraryFilter.Range(2750, 2800), false)));
        Clock clock = new Clock() {
            @Override
            public ZoneOffset getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(java.time.ZoneId zone) {
                return this;
            }

            @Override
            public Instant instant() {
                return now;
            }
        };
        woodpecker = new WoodpeckerService(application.getBean(WoodpeckerStore.class),
                application.getBean(OpeningCards.class),
                application.getBean(PuzzleLibrary.class), corpus, level, clock);
    }

    @AfterEach
    void stop() {
        application.close();
    }

    @Test
    void aSetHasOnlyPuzzlesOfItsRatingsAndKeepsItsOrderInEveryCycle() {
        puzzles(4, "fork middlegame");
        puzzle(TWO_MOVES, TWO_MOVES_LINE, 2749, "fork", "");
        puzzle(TWO_MOVES, TWO_MOVES_LINE, 2800, "fork", "");

        assertThat(woodpecker.overview(OWNER).low()).isEqualTo(2750);
        assertThat(woodpecker.overview(OWNER).high()).isEqualTo(2800);
        assertThat(woodpecker.create(OWNER, Kind.MIXED)).isEqualTo(CreateOutcome.CREATED);
        SetEntry set = current(Kind.MIXED);
        assertThat(set.size()).isEqualTo(4);
        assertThat(set.status()).isEqualTo(Status.SOLVING);
        assertThat(set.cycles()).singleElement().satisfies(cycle -> {
            assertThat(cycle.targetDays()).isEqualTo(28);
            assertThat(cycle.startedAt()).isNull();
        });

        List<Long> order = order(set.id());
        solveCycle(set.id(), Duration.ofDays(3));
        assertThat(woodpecker.startCycle(OWNER, set.id())).isTrue();
        // A new level and a smaller library leave the set as it is.
        rating = 1500;
        assertThat(order(set.id())).isEqualTo(order);
        assertThat(woodpecker.open(OWNER, set.id()).attempt().size()).isEqualTo(4);
        assertThat(current(Kind.MIXED).low()).isEqualTo(2750);
    }

    @Test
    void rightMovesGivePointsAndAWrongMoveEndsThePuzzle() {
        puzzles(3, "fork");
        long set = create(Kind.MIXED);

        Attempt first = open(set);
        assertThat(first.positionFen()).isEqualTo(TWO_MOVES);
        now = now.plusSeconds(5);
        assertThat(woodpecker.move(OWNER, first.attemptId(), "d2d9").outcome()).isEqualTo(StepOutcome.ILLEGAL);
        assertThat(woodpecker.move(OWNER, first.attemptId(), "g1a7").outcome()).isEqualTo(StepOutcome.ILLEGAL);
        Step right = woodpecker.move(OWNER, first.attemptId(), "d2d8");
        assertThat(right).isEqualTo(new Step(StepOutcome.CORRECT, "a8d8", null));
        now = now.plusSeconds(5);
        Step solved = woodpecker.move(OWNER, first.attemptId(), "d1d8");
        assertThat(solved.outcome()).isEqualTo(StepOutcome.SOLVED);
        assertThat(solved.result().points()).isEqualTo(2);
        assertThat(solved.result().maxPoints()).isEqualTo(2);
        assertThat(solved.result().elapsedMillis()).isEqualTo(10_000);
        assertThat(solved.result().remainingMoves()).isEmpty();
        assertThat(woodpecker.move(OWNER, first.attemptId(), "d2d8").outcome()).isEqualTo(StepOutcome.NOT_FOUND);

        Attempt second = open(set);
        assertThat(second.position()).isEqualTo(2);
        woodpecker.move(OWNER, second.attemptId(), "d2d8");
        Step missed = woodpecker.move(OWNER, second.attemptId(), "d1d2");
        assertThat(missed.outcome()).isEqualTo(StepOutcome.MISSED);
        assertThat(missed.result().points()).isOne();
        assertThat(missed.result().remainingMoves()).containsExactly("d1d8");
        assertThat(missed.result().cycleOver()).isFalse();

        Step shown = woodpecker.giveUp(OWNER, open(set).attemptId());
        assertThat(shown.outcome()).isEqualTo(StepOutcome.MISSED);
        assertThat(shown.result().points()).isZero();
        assertThat(shown.result().remainingMoves()).isEqualTo(TWO_MOVES_LINE);
        assertThat(shown.result().cycleOver()).isTrue();

        CycleEntry cycle = current(Kind.MIXED).cycles().getFirst();
        assertThat(cycle.done()).isEqualTo(3);
        assertThat(cycle.solved()).isOne();
        assertThat(cycle.points()).isEqualTo(3);
        assertThat(cycle.maxPoints()).isEqualTo(6);
        assertThat(woodpecker.themes(OWNER, set)).hasValue(List.of(new ThemeResult(1, "fork", 3, 1)));
    }

    @Test
    void theClockStopsWhilePausedAndALeftPuzzleStartsAgain() {
        puzzles(1, "fork");
        long set = create(Kind.MIXED);
        Attempt left = open(set);
        now = now.plusSeconds(100);

        Attempt attempt = open(set);
        assertThat(attempt.position()).isOne();
        assertThat(woodpecker.move(OWNER, left.attemptId(), "d2d8").outcome()).isEqualTo(StepOutcome.NOT_FOUND);
        now = now.plusSeconds(3);
        assertThat(woodpecker.pause(OWNER, attempt.attemptId(), true)).isTrue();
        now = now.plusSeconds(500);
        assertThat(woodpecker.pause(OWNER, attempt.attemptId(), true)).isTrue();
        assertThat(woodpecker.move(OWNER, attempt.attemptId(), "d2d8").outcome()).isEqualTo(StepOutcome.PAUSED);
        assertThat(woodpecker.pause(OWNER, attempt.attemptId(), false)).isTrue();
        now = now.plusSeconds(4);
        woodpecker.move(OWNER, attempt.attemptId(), "d2d8");
        assertThat(woodpecker.move(OWNER, attempt.attemptId(), "d1d8").result().elapsedMillis()).isEqualTo(7_000);
        assertThat(woodpecker.pause(OWNER, attempt.attemptId(), true)).isFalse();
    }

    @Test
    void eachCycleHasHalfTheDaysAndTheSetEndsWithACycleInOneDay() {
        puzzles(2, "fork");
        long set = create(Kind.MIXED);
        assertThat(woodpecker.startCycle(OWNER, set)).isFalse();
        solveCycle(set, Duration.ofDays(9));

        SetEntry resting = current(Kind.MIXED);
        assertThat(resting.status()).isEqualTo(Status.RESTING);
        assertThat(resting.cycles().getFirst().days()).isEqualTo(9);
        assertThat(woodpecker.open(OWNER, set).outcome()).isEqualTo(OpenOutcome.CYCLE_OVER);
        assertThat(woodpecker.startCycle(OWNER, set)).isTrue();
        assertThat(woodpecker.startCycle(OWNER, set)).isFalse();

        CycleEntry second = current(Kind.MIXED).cycles().getLast();
        assertThat(second.number()).isEqualTo(2);
        assertThat(second.targetDays()).isEqualTo(5);
        assertThat(second.targetMillis()).isEqualTo(resting.cycles().getFirst().elapsedMillis() / 2);
        solveCycle(set, Duration.ofHours(20));
        assertThat(current(Kind.MIXED).status()).isEqualTo(Status.FINISHED);
        assertThat(woodpecker.startCycle(OWNER, set)).isFalse();
    }

    @Test
    void theSeventhCycleIsTheLast() {
        puzzles(2, "fork");
        long set = create(Kind.MIXED);
        for (int cycle = 1; cycle < 7; cycle++) {
            solveCycle(set, Duration.ofDays(3));
            assertThat(woodpecker.startCycle(OWNER, set)).isTrue();
        }
        solveCycle(set, Duration.ofDays(3));
        assertThat(current(Kind.MIXED).status()).isEqualTo(Status.FINISHED);
        assertThat(current(Kind.MIXED).cycles()).hasSize(7);
    }

    @Test
    void afterFourWeeksThePuzzlesDoneBecomeTheSet() {
        puzzles(5, "fork");
        long set = create(Kind.MIXED);
        // Four weeks before the first Puzzle do not count.
        now = now.plus(Duration.ofDays(60));
        solve(open(set));
        solve(open(set));
        open(set);
        now = now.plus(Duration.ofDays(28));

        assertThat(current(Kind.MIXED).status()).isEqualTo(Status.TIME_UP);
        assertThat(woodpecker.open(OWNER, set).outcome()).isEqualTo(OpenOutcome.CYCLE_OVER);
        assertThat(woodpecker.startCycle(OWNER, set)).isTrue();
        SetEntry trimmed = current(Kind.MIXED);
        assertThat(trimmed.size()).isEqualTo(2);
        assertThat(trimmed.cycles().getFirst().days()).isEqualTo(28);
        assertThat(trimmed.cycles().getLast().targetDays()).isEqualTo(14);
        solveCycle(set, Duration.ofDays(2));
        assertThat(current(Kind.MIXED).status()).isEqualTo(Status.RESTING);
    }

    @Test
    void aNewSetKeepsTheResultsOfTheOldOneAndOtherKindsGoOn() {
        puzzles(2, "fork middlegame");
        puzzles(1, "fork endgame");
        long middlegame = create(Kind.MIDDLEGAME);
        long first = create(Kind.MIXED);
        assertThat(current(Kind.MIDDLEGAME).size()).isEqualTo(2);
        assertThat(current(Kind.MIXED).size()).isEqualTo(3);
        solve(open(first));
        Attempt open = open(first);
        assertThat(current(Kind.MIXED).ratingChanged()).isFalse();
        ownRating = 3020;
        assertThat(current(Kind.MIXED).ratingChanged()).isTrue();

        long second = create(Kind.MIXED);
        assertThat(second).isNotEqualTo(first);
        assertThat(current(Kind.MIXED).ratingChanged()).isFalse();
        assertThat(kind(Kind.MIXED).earlier()).singleElement().satisfies(set -> {
            assertThat(set.id()).isEqualTo(first);
            assertThat(set.status()).isEqualTo(Status.CLOSED);
            assertThat(set.cycles().getFirst().done()).isOne();
        });
        assertThat(woodpecker.move(OWNER, open.attemptId(), "d2d8").outcome()).isEqualTo(StepOutcome.NOT_FOUND);
        assertThat(woodpecker.open(OWNER, first).outcome()).isEqualTo(OpenOutcome.NOT_FOUND);
        assertThat(woodpecker.startCycle(OWNER, first)).isFalse();
        assertThat(woodpecker.themes(OWNER, first)).hasValueSatisfying(themes -> assertThat(themes).hasSize(1));
        assertThat(current(Kind.MIDDLEGAME).id()).isEqualTo(middlegame);
    }

    @Test
    void theOpeningSetHasOnlyTheOwnersSideOfTheOwnersOpenings() {
        puzzle(TWO_MOVES, TWO_MOVES_LINE, 2760, "opening short", "Queens_Pawn_Game Queens_Pawn_Game_London_System");
        puzzle(BLACK_TO_MOVE, List.of("d8d1"), 2760, "opening short",
                "Caro-Kann_Defense Caro-Kann_Defense_Advance_Variation");
        puzzle(TWO_MOVES, TWO_MOVES_LINE, 2760, "opening short", "Caro-Kann_Defense");
        puzzle(TWO_MOVES, TWO_MOVES_LINE, 2760, "middlegame short", "Queens_Pawn_Game_London_System");
        puzzle(BLACK_TO_MOVE, List.of("d8d1"), 2760, "opening short", "Sicilian_Defense");
        assertThat(woodpecker.create(OWNER, Kind.OPENING)).isEqualTo(CreateOutcome.NO_PUZZLES);
        application.getBean(OpeningCards.class).save(OWNER, List.of(
                new OpeningCards.Card("London_System", "London System", null, List.of(new OpeningCards.Variation(
                        "Queens_Pawn_Game_London_System", "Queen's Pawn Game London System")), List.of(), List.of()),
                new OpeningCards.Card("Caro-Kann_Defense", "Caro-Kann Defense", null, List.of(), List.of(), List.of())));
        create(Kind.OPENING);

        assertThat(jdbc.queryForList("SELECT picked_for FROM training_woodpecker_puzzle ORDER BY picked_for", String.class))
                .containsExactly("Caro-Kann Defense", "London System");
    }

    @Test
    void theOpeningSetHasAtMost500PuzzlesAndFitsALongName() {
        for (int index = 0; index < 501; index++) {
            puzzle(TWO_MOVES, TWO_MOVES_LINE, 2760, "opening short", "Long_Opening");
        }
        application.getBean(OpeningCards.class).save(OWNER, List.of(new OpeningCards.Card(
                "Long_Opening", "L".repeat(300), null, List.of(), List.of(), List.of())));
        create(Kind.OPENING);

        assertThat(current(Kind.OPENING).size()).isEqualTo(500);
        assertThat(jdbc.queryForList("SELECT DISTINCT picked_for FROM training_woodpecker_puzzle", String.class))
                .containsExactly("L".repeat(40));
    }

    @Test
    void aSetNeedsTheDownloadedLibraryWithItsRatings() {
        assertThat(woodpecker.create(OWNER, Kind.MIXED)).isEqualTo(CreateOutcome.NO_PUZZLES);
        puzzles(1, "fork");
        version = PuzzleCorpus.STARTER_VERSION;
        assertThat(woodpecker.overview(OWNER).library()).isEqualTo(Library.DOWNLOADING);
        assertThat(woodpecker.create(OWNER, Kind.MIXED)).isEqualTo(CreateOutcome.LIBRARY_NOT_READY);
        version = "v1";
        rating = 2000;
        assertThat(woodpecker.overview(OWNER).library()).isEqualTo(Library.OTHER_RATINGS);
        waiting = true;
        assertThat(woodpecker.overview(OWNER).library()).isEqualTo(Library.PREPARING);
        assertThat(woodpecker.create(OWNER, Kind.MIXED)).isEqualTo(CreateOutcome.LIBRARY_NOT_READY);
        assertThat(kind(Kind.MIXED).current()).isNull();
    }

    @Test
    void anotherAccountReachesNothingAndNothingCountsInTheTrainingLists() {
        puzzles(2, "fork");
        long set = create(Kind.MIXED);
        Attempt attempt = open(set);

        assertThat(woodpecker.overview(OTHER).kinds()).allSatisfy(kind -> assertThat(kind.current()).isNull());
        assertThat(woodpecker.open(OTHER, set).outcome()).isEqualTo(OpenOutcome.NOT_FOUND);
        assertThat(woodpecker.startCycle(OTHER, set)).isFalse();
        assertThat(woodpecker.themes(OTHER, set)).isEmpty();
        assertThat(woodpecker.move(OTHER, attempt.attemptId(), "d2d8").outcome()).isEqualTo(StepOutcome.NOT_FOUND);
        assertThat(woodpecker.giveUp(OTHER, attempt.attemptId()).outcome()).isEqualTo(StepOutcome.NOT_FOUND);
        assertThat(woodpecker.pause(OTHER, attempt.attemptId(), true)).isFalse();

        solve(attempt);
        woodpecker.giveUp(OWNER, open(set).attemptId());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_attempt", Integer.class)).isZero();
        assertThat(application.getBean(PuzzleTraining.class).listCounts(OWNER))
                .allSatisfy(list -> assertThat(list.puzzles()).isZero());
    }

    @Test
    void solvingGoesOnWhileTheLibraryIsBeingStored() throws Exception {
        puzzles(150, "fork");
        long set = create(Kind.MIXED);
        // The app's own service, whose changes run in transactions.
        Woodpecker running = application.getBean(Woodpecker.class);
        AtomicBoolean stop = new AtomicBoolean();
        AtomicInteger writes = new AtomicInteger();
        try (var executor = Executors.newSingleThreadExecutor()) {
            Future<?> library = executor.submit(() -> {
                while (!stop.get()) {
                    jdbc.update("UPDATE training_puzzle_current SET play_count = play_count + 1 WHERE rating = 2750");
                    writes.incrementAndGet();
                }
            });
            try {
                for (int index = 0; index < 150; index++) {
                    long attempt = running.open(OWNER, set).attempt().attemptId();
                    assertThat(running.pause(OWNER, attempt, true)).isTrue();
                    assertThat(running.pause(OWNER, attempt, false)).isTrue();
                    assertThat(running.move(OWNER, attempt, "d2d8").outcome()).isEqualTo(StepOutcome.CORRECT);
                    assertThat(running.giveUp(OWNER, attempt).outcome()).isEqualTo(StepOutcome.MISSED);
                }
            } finally {
                stop.set(true);
            }
            library.get(30, TimeUnit.SECONDS);
        }
        assertThat(writes).hasPositiveValue();
        assertThat(current(Kind.MIXED).cycles().getFirst().done()).isEqualTo(150);
    }

    private long create(Kind kind) {
        assertThat(woodpecker.create(OWNER, kind)).isEqualTo(CreateOutcome.CREATED);
        return current(kind).id();
    }

    private KindEntry kind(Kind kind) {
        return woodpecker.overview(OWNER).kinds().stream().filter(entry -> entry.kind() == kind)
                .findFirst().orElseThrow();
    }

    private SetEntry current(Kind kind) {
        SetEntry current = kind(kind).current();
        assertThat(current).isNotNull();
        return current;
    }

    private Attempt open(long set) {
        var opened = woodpecker.open(OWNER, set);
        assertThat(opened.outcome()).isEqualTo(OpenOutcome.OPENED);
        return opened.attempt();
    }

    private void solve(Attempt attempt) {
        now = now.plusSeconds(1);
        woodpecker.move(OWNER, attempt.attemptId(), "d2d8");
        assertThat(woodpecker.move(OWNER, attempt.attemptId(), "d1d8").outcome()).isEqualTo(StepOutcome.SOLVED);
    }

    /** Solves the whole cycle; the last Puzzle is opened and solved {@code length} after the first. */
    private void solveCycle(long set, Duration length) {
        Attempt attempt = open(set);
        Instant end = now.plus(length);
        while (attempt.position() < attempt.size()) {
            solve(attempt);
            attempt = open(set);
        }
        now = end.minusSeconds(1);
        attempt = open(set);
        solve(attempt);
    }

    private List<Long> order(long set) {
        return jdbc.queryForList("SELECT puzzle_id FROM training_woodpecker_puzzle WHERE set_id = ? ORDER BY position",
                Long.class, set);
    }

    private void puzzles(int count, String themes) {
        for (int index = 0; index < count; index++) {
            puzzle(TWO_MOVES, TWO_MOVES_LINE, 2750 + index % 50, themes, "");
        }
    }

    private void puzzle(String fen, List<String> solution, int puzzleRating, String themes, String openings) {
        String externalId = "wood" + nextPuzzle++;
        jdbc.update("""
                INSERT INTO training_puzzle (
                    provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES ('lichess-puzzle-database', ?, ?, ?, 'a1a2', ?, ?, ?, 'CC0-1.0', 0)
                """, externalId, fen, "a1a2 " + String.join(" ", solution), fen,
                String.join(" ", solution), "https://lichess.org/training/" + externalId);
        long id = jdbc.queryForObject("SELECT last_insert_rowid()", Long.class);
        jdbc.update("""
                INSERT INTO training_puzzle_current (
                    puzzle_id, rating, rating_deviation, popularity, play_count, source_themes, source_opening_tags
                ) VALUES (?, ?, 80, 90, 500, ?, ?)
                """, id, puzzleRating, themes, openings);
        jdbc.update("""
                INSERT INTO training_puzzle_observation (
                    puzzle_id, snapshot_id, rating, rating_deviation, popularity, play_count,
                    source_themes, source_opening_tags
                ) SELECT ?, id, ?, 80, 90, 500, ?, ? FROM training_puzzle_snapshot ORDER BY id LIMIT 1
                """, id, puzzleRating, themes, openings);
    }

    private static <T> T fake(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, handler));
    }
}
