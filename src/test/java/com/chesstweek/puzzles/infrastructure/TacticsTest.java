package com.chesstweek.puzzles.infrastructure;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.Tactics;
import com.chesstweek.puzzles.api.Tactics.Band;
import com.chesstweek.puzzles.api.Tactics.Choice;
import com.chesstweek.puzzles.api.Tactics.NewSet;
import com.chesstweek.puzzles.api.Tactics.NextOutcome;
import com.chesstweek.puzzles.api.Tactics.Order;
import com.chesstweek.puzzles.api.Tactics.SetState;
import com.chesstweek.puzzles.api.Tactics.Size;
import com.chesstweek.puzzles.application.MotifFingerprints;
import com.chesstweek.puzzles.application.PuzzleCorpusStore;
import com.chesstweek.puzzles.application.PuzzleLevelStore;
import com.chesstweek.puzzles.application.TacticStore;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Tactical recognition over real positions inserted per test: the sizes of the choices, the sets with
 * their order, resume and restart, the Mastered skip, and the fingerprints filled by every import and,
 * when missing, at startup.
 */
class TacticsTest {

    private static final Band FROM_1600 = new Band(1600, 1650);
    private static final Band FROM_1700 = new Band(1700, 1750);
    private static final Band FROM_1950 = new Band(1950, 2000);

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";

    /** 4p7AO, 14 pieces: 1.Ne7+ forks king and bishop; a knight fork. */
    private static final String KNIGHT = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";
    private static final List<String> KNIGHT_SOLUTION = List.of("c8e7", "g8f7", "e7f5");
    /** aIyXQ: 1.Ra7+ Kf6 2.Nh5+ forks king and rook. */
    private static final String ROOK_CHECK = "8/4k1r1/8/8/2r2N2/6PK/R7/8 w - - 3 52";
    private static final List<String> ROOK_CHECK_SOLUTION = List.of("a2a7", "e7f6", "f4h5", "f6g6", "h5g7");
    /** P2udC: 1...c4 forks rook and bishop; a pawn fork. */
    private static final String PAWN = "3r4/3r1pk1/3p2p1/1ppQ3p/4P2q/1BPR2R1/PP6/6K1 b - - 3 31";
    private static final List<String> PAWN_SOLUTION = List.of("c5c4", "b3c4", "b5c4");
    /** lDWH9: no fork. */
    private static final String NO_FORK = "5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27";
    private static final List<String> NO_FORK_SOLUTION = List.of("b2g7", "g8g7", "g2f3");

    /** 02fsg: 1.Rd1 pins the bishop on d4 to the king and wins it. */
    private static final String ROOK_WINS = "6r1/1p1k3p/8/1p4p1/3b4/1P2N1B1/2P3PP/1b2R1K1 w - - 6 23";
    private static final List<String> ROOK_WINS_SOLUTION = List.of("e1d1", "d7e6", "d1d4");
    /** 00zqB: 1.Qh7+, and the bishop on g6 cannot take, held by the rook on g1. */
    private static final String ROOK_HOLDS = "3r1rk1/pp6/5pb1/5q2/2p5/P2P4/1PP4Q/2K3RR w - - 0 28";
    private static final List<String> ROOK_HOLDS_SOLUTION = List.of("h2h7");
    /** 00LNH: 1...Bf5 pins the queen to the king and wins it. */
    private static final String BISHOP_WINS = "1k2r3/pp2r2p/2pqbpp1/3n4/3P1p2/1B3N1P/PPQB1PP1/1K1RR3 b - - 3 22";
    private static final List<String> BISHOP_WINS_SOLUTION = List.of("e6f5", "c2f5", "g6f5");

    @TempDir
    Path directory;

    @Test
    void sizesFollowTheChoicesOfEachTacticAndTheBands() {
        try (var application = start()) {
            clear(application);
            Inserter forks = new Inserter(jdbc(application), "fork");
            forks.puzzles(11, KNIGHT, KNIGHT_SOLUTION, 1600);
            forks.puzzles(3, ROOK_CHECK, ROOK_CHECK_SOLUTION, 1950);
            forks.puzzles(10, PAWN, PAWN_SOLUTION, 1600);
            // Outside every band, below the quality limits, and without a fork.
            forks.puzzle(KNIGHT, KNIGHT_SOLUTION, 1400, 90);
            forks.puzzle(KNIGHT, KNIGHT_SOLUTION, 2300, 90);
            forks.puzzle(KNIGHT, KNIGHT_SOLUTION, 1600, 50);
            forks.puzzle(NO_FORK, NO_FORK_SOLUTION, 1600, 90);
            Inserter pins = new Inserter(jdbc(application), "pin");
            pins.puzzles(12, ROOK_WINS, ROOK_WINS_SOLUTION, 1600);
            pins.puzzles(11, ROOK_HOLDS, ROOK_HOLDS_SOLUTION, 1700);
            pins.puzzles(9, BISHOP_WINS, BISHOP_WINS_SOLUTION, 1600);
            refresh(application);

            assertThat(tactics(application).sizes()).containsExactlyInAnyOrder(
                    new Size("fork", "knight", null, FROM_1600, 11),
                    new Size("fork", "knight", null, FROM_1950, 3),
                    new Size("fork", "pawn", null, FROM_1600, 10),
                    new Size("pin", "rook", "takes", FROM_1600, 12),
                    new Size("pin", "rook", "holds", FROM_1700, 11),
                    new Size("pin", "bishop", "takes", FROM_1600, 9));
        }
    }

    @Test
    void aSetHoldsTwentyPuzzlesAndTheNextOneBringsThoseNotHadYet() {
        try (var application = start()) {
            clear(application);
            List<Long> all = new Inserter(jdbc(application), "fork").puzzles(25, KNIGHT, KNIGHT_SOLUTION, 1600);
            refresh(application);
            Tactics tactics = tactics(application);
            Choice knight = new Choice("fork", "knight", null, FROM_1600, Order.PIECES);

            assertThat(tactics.set(OWNER, knight)).isEmpty();
            List<Long> first = play(tactics, OWNER, knight, 1, 20);
            assertThat(first).doesNotHaveDuplicates().isSubsetOf(all);
            assertThat(tactics.next(OWNER, knight).outcome()).isEqualTo(NextOutcome.SET_COMPLETE);
            assertThat(tactics.set(OWNER, knight)).contains(new SetState(1, 20, 20, 0));

            assertThat(tactics.newSet(OWNER, knight)).isEqualTo(NewSet.DRAWN);
            assertThat(tactics.set(OWNER, knight)).contains(new SetState(2, 20, 0, 0));
            List<Long> fresh = new ArrayList<>(all);
            fresh.removeAll(first);
            assertThat(play(tactics, OWNER, knight, 2, 20)).doesNotHaveDuplicates().containsAll(fresh);

            // Another account, and another choice of the same Puzzles, have their own sets.
            assertThat(tactics.set(OTHER, knight)).isEmpty();
            assertThat(tactics.set(OWNER, new Choice("fork", null, null, FROM_1600, Order.PIECES))).isEmpty();
        }
    }

    @Test
    void aChoiceLeftOpenIsMixedAndOneWithTooFewPuzzlesIsNotPlayed() {
        try (var application = start()) {
            clear(application);
            Inserter pins = new Inserter(jdbc(application), "pin");
            List<Long> rookTakes = pins.puzzles(6, ROOK_WINS, ROOK_WINS_SOLUTION, 1600);
            List<Long> bishopTakes = pins.puzzles(5, BISHOP_WINS, BISHOP_WINS_SOLUTION, 1600);
            List<Long> rookHolds = pins.puzzles(4, ROOK_HOLDS, ROOK_HOLDS_SOLUTION, 1600);
            refresh(application);
            Tactics tactics = tactics(application);

            // A group of twenty or fewer is one set.
            assertThat(play(tactics, OWNER, new Choice("pin", null, "takes", FROM_1600, Order.PIECES), 1, 11))
                    .containsExactlyInAnyOrderElementsOf(joined(rookTakes, bishopTakes));
            assertThat(play(tactics, OWNER, new Choice("pin", "rook", null, FROM_1600, Order.PIECES), 1, 10))
                    .containsExactlyInAnyOrderElementsOf(joined(rookTakes, rookHolds));
            assertThat(play(tactics, OWNER, new Choice("pin", null, null, FROM_1600, Order.PIECES), 1, 15)).hasSize(15);

            for (Choice unknown : List.of(new Choice("pin", "rook", "takes", FROM_1600, Order.PIECES),
                    new Choice("pin", "dragon", null, FROM_1600, Order.PIECES), new Choice("pin", null, "check", FROM_1600, Order.PIECES),
                    new Choice("fork", null, null, FROM_1600, Order.PIECES), new Choice("pin", null, null, FROM_1700, Order.PIECES))) {
                assertThat(tactics.next(OWNER, unknown).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
                assertThat(tactics.newSet(OWNER, unknown)).isEqualTo(NewSet.NOT_FOUND);
                assertThat(tactics.set(OWNER, unknown)).isEmpty();
            }
            assertThat(tactics.next(OWNER, new Choice("pin", null, null, new Band(1550, 1600), Order.PIECES)).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
        }
    }

    @Test
    void aSetGoesFromClearBoardsToCrowdedOnes() {
        try (var application = start()) {
            clear(application);
            Inserter forks = new Inserter(jdbc(application), "fork");
            // 7 and 14 pieces; the pawn forks are given a crowded board and a long solution below.
            List<Long> clear = forks.puzzles(10, ROOK_CHECK, ROOK_CHECK_SOLUTION, 1600);
            List<Long> middle = forks.puzzles(30, KNIGHT, KNIGHT_SOLUTION, 1600);
            List<Long> crowded = forks.puzzles(10, PAWN, PAWN_SOLUTION, 1600);
            refresh(application);
            jdbc(application).update("UPDATE training_tactic_member SET pieces = 20, plies = 5 WHERE first_choice = 'pawn'");

            List<Long> set = play(tactics(application), OWNER, new Choice("fork", null, null, FROM_1600, Order.PIECES), 1, 20);
            assertThat(clear).containsAll(set.subList(0, 3));
            assertThat(middle).containsAll(set.subList(3, 14).stream().filter(id -> !crowded.contains(id)).toList());
            assertThat(set.subList(3, 14)).doesNotContainAnyElementsOf(clear);
            assertThat(crowded).containsAll(set.subList(14, 20));
        }
    }

    @Test
    void eachOrderHasItsOwnSetAndASetOfEveryRatingRises() {
        try (var application = start()) {
            clear(application);
            Inserter forks = new Inserter(jdbc(application), "fork");
            List<Long> hard = forks.puzzles(6, KNIGHT, KNIGHT_SOLUTION, 1950);
            List<Long> easy = forks.puzzles(6, KNIGHT, KNIGHT_SOLUTION, 1600);
            refresh(application);
            Tactics tactics = tactics(application);

            // Neither step has enough Puzzles of its own.
            assertThat(tactics.next(OWNER, new Choice("fork", null, null, FROM_1600, Order.RATING)).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            Choice rising = new Choice("fork", null, null, null, Order.RATING);
            List<Long> set = play(tactics, OWNER, rising, 1, 12);
            assertThat(set.subList(0, 6)).containsExactlyInAnyOrderElementsOf(easy);
            assertThat(set.subList(6, 12)).containsExactlyInAnyOrderElementsOf(hard);

            Choice random = new Choice("fork", null, null, null, Order.RANDOM);
            assertThat(tactics.set(OWNER, random)).isEmpty();
            assertThat(play(tactics, OWNER, random, 1, 12)).containsExactlyInAnyOrderElementsOf(set);
            assertThat(tactics.newSet(OWNER, random)).isEqualTo(NewSet.DRAWN);
            assertThat(tactics.set(OWNER, rising)).contains(new SetState(1, 12, 12, 0));
        }
    }

    @Test
    void aSetResumesAfterARestartAndCountsOnlyCleanSolutions() {
        Choice knight = new Choice("fork", "knight", null, FROM_1600, Order.PIECES);
        List<Long> served;
        try (var application = start()) {
            clear(application);
            new Inserter(jdbc(application), "fork").puzzles(12, KNIGHT, KNIGHT_SOLUTION, 1600);
            refresh(application);
            Tactics tactics = tactics(application);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);

            Tactics.Next clean = tactics.next(OWNER, knight);
            assertThat(solve(training, clean).outcome()).isEqualTo(PuzzleTraining.MoveOutcome.SOLVED);
            // Solving it updates the same Training List state as any other Puzzle.
            assertThat(training.performance(OWNER, clean.attempt().puzzleId())).contains(
                    new PuzzleTraining.Performance(PuzzleTraining.TrainingList.RETIRING, 0, 0));
            Tactics.Next corrected = tactics.next(OWNER, knight);
            training.move(OWNER, corrected.attempt().attemptId(), "g1h1");
            solve(training, corrected);
            // The third is left unfinished, and its place is used all the same.
            Tactics.Next left = tactics.next(OWNER, knight);
            assertThat(left.set()).isEqualTo(new SetState(1, 12, 3, 1));
            served = List.of(clean.attempt().puzzleId(), corrected.attempt().puzzleId(), left.attempt().puzzleId());
        }
        try (var application = start()) {
            Tactics tactics = tactics(application);
            assertThat(tactics.set(OWNER, knight)).contains(new SetState(1, 12, 3, 1));
            Tactics.Next next = tactics.next(OWNER, knight);
            assertThat(next.set()).isEqualTo(new SetState(1, 12, 4, 1));
            assertThat(served).doesNotContain(next.attempt().puzzleId());
        }
    }

    @Test
    void masteredPuzzlesAreLeftOutAndAPuzzleTheLibraryLostIsSkipped() {
        try (var application = start()) {
            clear(application);
            List<Long> all = new Inserter(jdbc(application), "fork").puzzles(12, KNIGHT, KNIGHT_SOLUTION, 1600);
            refresh(application);
            Tactics tactics = tactics(application);
            Choice knight = new Choice("fork", "knight", null, FROM_1600, Order.PIECES);
            master(application, all.get(0));

            assertThat(tactics.newSet(OWNER, knight)).isEqualTo(NewSet.DRAWN);
            assertThat(tactics.set(OWNER, knight)).contains(new SetState(1, 11, 0, 0));
            jdbc(application).update("UPDATE training_tactic_set_item SET puzzle_id = 999999999 WHERE position = 1");
            assertThat(tactics.next(OWNER, knight).set()).isEqualTo(new SetState(1, 10, 1, 0));
            // A set with nothing left in it is drawn again.
            jdbc(application).update("UPDATE training_tactic_set_item SET puzzle_id = 999999999, attempt_id = NULL");
            assertThat(tactics.next(OWNER, knight).set()).isEqualTo(new SetState(2, 11, 1, 0));

            all.subList(1, 12).forEach(id -> master(application, id));
            assertThat(tactics.newSet(OWNER, knight)).isEqualTo(NewSet.ALL_MASTERED);
            // The present set stays, and an account without one gets the Puzzles.
            assertThat(tactics.set(OWNER, knight)).isPresent();
            jdbc(application).update("DELETE FROM training_tactic_set");
            assertThat(tactics.next(OWNER, knight).outcome()).isEqualTo(NextOutcome.ALL_MASTERED);
            assertThat(tactics.next(OTHER, knight).outcome()).isEqualTo(NextOutcome.STARTED);
        }
    }

    @Test
    void bandsFollowTheLibrarysRangeAndTheFeaturesOwnRating() {
        try (var application = start()) {
            clear(application);
            new Inserter(jdbc(application), "fork").puzzles(10, PAWN, PAWN_SOLUTION, 1600);
            StoredLibraryFilter.save(jdbc(application), new PuzzleLibraryFilter(1400, 1700, 500, -100, 0));
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            assertThat(sizes(application, "pawn")).containsExactly(new Size("fork", "pawn", null, FROM_1600, 10));
            assertThat(tactics(application).next(OWNER, new Choice("fork", "pawn", null, FROM_1700, Order.PIECES)).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(tactics(application).next(OWNER, new Choice("fork", "pawn", null, FROM_1600, Order.PIECES)).outcome())
                    .isEqualTo(NextOutcome.STARTED);

            // A rating of its own changes the bands, and the library's range stays.
            JdbcTemplate jdbc = jdbc(application);
            StoredLibraryFilter.save(jdbc, new PuzzleLibraryFilter(1900, 2200, 500, -100, 0)
                    .withExtra(List.of(new PuzzleLibraryFilter.Range(1400, 1700))));
            application.getBean(PuzzleLevelStore.class).saveFeature(PuzzleFeature.TACTIC_PATTERNS, 1650);
            application.getBean(PuzzleCorpusStore.class).switchTo(StoredLibraryFilter.current(jdbc));
            assertThat(sizes(application, "pawn")).containsExactly(new Size("fork", "pawn", null, FROM_1600, 10));
            assertThat(FeatureRanges.current(jdbc, PuzzleFeature.PUZZLES))
                    .isEqualTo(new PuzzleLibraryFilter.Range(1900, 2200));

            // A rating the library has no Puzzles for leaves the feature on the library's range.
            application.getBean(PuzzleLevelStore.class).saveFeature(PuzzleFeature.TACTIC_PATTERNS, 1000);
            application.getBean(PuzzleCorpusStore.class).switchTo(StoredLibraryFilter.current(jdbc));
            assertThat(FeatureRanges.current(jdbc, PuzzleFeature.TACTIC_PATTERNS))
                    .isEqualTo(new PuzzleLibraryFilter.Range(1900, 2200));
        }
    }

    @Test
    void theFingerprintsAFilterWillNeedAreKnownBeforeItIsTheLibrarys() {
        try (var application = start()) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Inserter hanging = new Inserter(jdbc, "hangingPiece");
            String fen = "6k1/8/8/3n4/8/8/8/3Q2K1 w - - 0 1";
            hanging.puzzle(fen, List.of("d1d5"), 1599, 90);
            long wanted = hanging.puzzle(fen, List.of("d1d5"), 1600, 90);
            hanging.puzzle(fen, List.of("d1d5"), 1650, 10);
            hanging.puzzle(fen, List.of("d1d5"), 1700, 90);
            TacticStore store = application.getBean(TacticStore.class);
            int rules = MotifFingerprints.RULES_VERSION;
            var filter = new PuzzleLibraryFilter(1600, 1700, 90, 80, 200);

            // The built-in library may hold more; none of the others here belongs.
            List<Long> pending = store.pendingFingerprints("hangingPiece", rules, filter);
            assertThat(pending).contains(wanted).doesNotContain(wanted - 1, wanted + 1, wanted + 2);
            store.saveFingerprints("hangingPiece", rules, pending.stream()
                    .map(id -> new TacticStore.Fingerprint(id, "qx_q-n", 4, 1)).toList());

            assertThat(store.pendingFingerprints("hangingPiece", rules, filter)).isEmpty();
            // Those of other rules count as missing.
            assertThat(store.pendingFingerprints("hangingPiece", rules + 1, filter)).isEqualTo(pending);
            StoredLibraryFilter.save(jdbc, filter);
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            assertThat(store.pendingFingerprints("hangingPiece", rules)).isEmpty();
        }
    }

    @Test
    void fingerprintsMissingOrFromOlderRulesAreFilledOnTheNextStart() {
        List<Size> before;
        try (var application = start()) {
            clear(application);
            Inserter forks = new Inserter(jdbc(application), "fork");
            forks.puzzles(10, KNIGHT, KNIGHT_SOLUTION, 1600);
            forks.puzzles(10, PAWN, PAWN_SOLUTION, 1600);
            refresh(application);
            before = tactics(application).sizes();
            assertThat(before).hasSize(2);
            jdbc(application).update("DELETE FROM training_puzzle_family_fingerprint WHERE family_key = 'p-rb'");
            jdbc(application).update("UPDATE training_puzzle_family_fingerprint SET rules_version = 0, family_key = 'q-kr'");
        }
        try (var application = start()) {
            assertThat(tactics(application).sizes()).isEqualTo(before);
        }
    }

    @Test
    void aStartRebuildsMissingMembersOnlyAndWithoutFingerprintingAgain() {
        try (var application = start()) {
            clear(application);
            new Inserter(jdbc(application), "fork").puzzles(10, KNIGHT, KNIGHT_SOLUTION, 1600);
            new Inserter(jdbc(application), "pin").puzzles(10, ROOK_WINS, ROOK_WINS_SOLUTION, 1600);
            refresh(application);
            // As after migration V78, or a restore; the pieces mark a fingerprint that is not computed again.
            jdbc(application).update("DELETE FROM training_tactic_size WHERE motif = 'fork'");
            jdbc(application).update("DELETE FROM training_tactic_member WHERE motif = 'fork'");
            jdbc(application).update("UPDATE training_puzzle_family_fingerprint SET pieces = 31");
        }
        try (var application = start()) {
            assertThat(tactics(application).sizes()).hasSize(2);
            assertThat(jdbc(application).queryForList(
                    "SELECT DISTINCT motif || pieces FROM training_tactic_member ORDER BY 1", String.class))
                    .containsExactly("fork31", "pin16");
        }
    }

    @Test
    void aSnapshotImportAddsItsForkPuzzles() throws Exception {
        // 4p7AO as Lichess publishes it: the opponent's setup move b1f5 comes first.
        Path imports = java.nio.file.Files.createDirectory(directory.resolve("imports"));
        StringBuilder csv = new StringBuilder(
                "PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate\n");
        for (int index = 0; index < 12; index++) {
            csv.append("F%04d,2N3k1/p5pp/1p3p2/4pP2/8/8/PP4PP/1b4K1 b - - 3 29,b1f5 c8e7 g8f7 e7f5,1600,70,95,500,fork short,https://lichess.org/game%04d,,%n"
                    .formatted(index, index));
        }
        java.nio.file.Files.writeString(imports.resolve("lichess.csv"), csv);

        try (var application = start()) {
            int before = knightsFrom1600(application);
            application.getBean(com.chesstweek.puzzles.api.PuzzleLibrary.class).importSnapshot(
                    new com.chesstweek.puzzles.api.PuzzleLibrary.ImportRequest(imports, "lichess.csv",
                            java.time.LocalDate.of(2026, 12, 1), null, 1500, 2300, 20));

            assertThat(knightsFrom1600(application)).isEqualTo(before + 12);
        }
    }

    /** The knight forks at 1600-1649. */
    private static int knightsFrom1600(ConfigurableApplicationContext application) {
        return sizes(application, "knight").stream().filter(size -> size.band().equals(FROM_1600))
                .mapToInt(Size::puzzles).sum();
    }

    private static List<Size> sizes(ConfigurableApplicationContext application, String piece) {
        return tactics(application).sizes().stream()
                .filter(size -> size.tactic().equals("fork") && size.first().equals(piece)).toList();
    }

    /** Starts the set's next {@code count} Puzzles, in a set of {@code count}. */
    private static List<Long> play(Tactics tactics, String account, Choice choice, int number, int count) {
        List<Long> served = new ArrayList<>();
        for (int started = 1; started <= count; started++) {
            Tactics.Next next = tactics.next(account, choice);
            assertThat(next.outcome()).isEqualTo(NextOutcome.STARTED);
            assertThat(next.set()).isEqualTo(new SetState(number, count, started, 0));
            served.add(next.attempt().puzzleId());
        }
        return served;
    }

    private static PuzzleTraining.@Nullable MoveResult<PuzzleTraining.Completion> solve(
            PuzzleTraining training, Tactics.Next next) {
        PuzzleTraining.MoveResult<PuzzleTraining.Completion> result = null;
        for (int index = 0; index < KNIGHT_SOLUTION.size(); index += 2) {
            result = training.move(OWNER, next.attempt().attemptId(), KNIGHT_SOLUTION.get(index));
        }
        return result;
    }

    private static List<Long> joined(List<Long> first, List<Long> second) {
        List<Long> all = new ArrayList<>(first);
        all.addAll(second);
        return all;
    }

    private static void master(ConfigurableApplicationContext application, long puzzleId) {
        jdbc(application).update("""
                INSERT INTO training_puzzle_performance (
                    account_id, puzzle_id, list, successes, strikes, classified_at_ms, updated_at_ms
                ) VALUES (?, ?, 'mastered', 0, 0, 0, 0)
                """, OWNER, puzzleId);
    }

    /** Takes the built-in Puzzles out of every Theme, so a test sees only its own. */
    private static void clear(ConfigurableApplicationContext application) {
        jdbc(application).update("DELETE FROM training_puzzle_category_member");
    }

    /** Makes 1500-2300 with the quality limits the library's, and rebuilds everything from it. */
    private static void refresh(ConfigurableApplicationContext application) {
        StoredLibraryFilter.save(jdbc(application), new PuzzleLibraryFilter(1500, 2300, 90, 80, 200));
        application.getBean(PuzzleCategoryIndex.class).refreshCounts();
    }

    /** Inserts current Puzzles of one Theme with distinct external IDs. */
    private static final class Inserter {

        private final JdbcTemplate jdbc;
        private final String theme;
        private int next = 1;

        Inserter(JdbcTemplate jdbc, String theme) {
            this.jdbc = jdbc;
            this.theme = theme;
        }

        List<Long> puzzles(int count, String fen, List<String> solution, int rating) {
            List<Long> ids = new ArrayList<>();
            for (int index = 0; index < count; index++) {
                ids.add(puzzle(fen, solution, rating, 90));
            }
            return List.copyOf(ids);
        }

        long puzzle(String fen, List<String> solution, int rating, int popularity) {
            String externalId = theme + "family" + next++;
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
                        puzzle_id, rating, rating_deviation, popularity, play_count,
                        source_themes, source_opening_tags
                    ) VALUES (?, ?, 80, ?, 500, ?, '')
                    """, id, rating, popularity, theme);
            // Like every library Puzzle, it was observed in a snapshot: the built-in one.
            jdbc.update("""
                    INSERT INTO training_puzzle_observation (
                        puzzle_id, snapshot_id, rating, rating_deviation, popularity, play_count,
                        source_themes, source_opening_tags
                    ) SELECT ?, id, ?, 80, ?, 500, ?, '' FROM training_puzzle_snapshot
                    ORDER BY id LIMIT 1
                    """, id, rating, popularity, theme);
            jdbc.update("""
                    INSERT INTO training_puzzle_category_member (category_id, puzzle_id)
                    SELECT id, ? FROM training_puzzle_category
                    WHERE kind = 'theme' AND classification_key = ?
                    """, id, theme);
            return id;
        }
    }

    private static Tactics tactics(ConfigurableApplicationContext application) {
        return application.getBean(Tactics.class);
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
