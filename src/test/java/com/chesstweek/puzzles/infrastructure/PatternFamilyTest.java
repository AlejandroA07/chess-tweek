package com.chesstweek.puzzles.infrastructure;

import java.nio.file.Path;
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
import com.chesstweek.puzzles.api.PatternFamilies.NextOutcome;
import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PatternFamilyStore;
import com.chesstweek.puzzles.application.PuzzleCorpusStore;
import com.chesstweek.puzzles.application.PuzzleLevelStore;
import com.chesstweek.puzzles.api.PuzzleTraining;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Fork families (Stage 9B), one per forking piece, over real fork positions inserted per test: the
 * families and their
 * shown packages, the order inside a package, resume and restart, the Mastered skip, and the
 * fingerprints filled by every import and, when missing, at startup.
 */
class PatternFamilyTest {

    private static final PatternFamilies.Band FROM_1500 = new PatternFamilies.Band(1500, 1700);
    private static final PatternFamilies.Band FROM_1700 = new PatternFamilies.Band(1700, 1900);
    private static final PatternFamilies.Band FROM_1900 = new PatternFamilies.Band(1900, 2100);

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";

    /** 4p7AO, 14 pieces: 1.Ne7+ forks king and bishop; a knight fork. */
    private static final String KNIGHT_14 = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";
    /** The same without the a2 pawn: 13 pieces. */
    private static final String KNIGHT_13 = "2N3k1/p5pp/1p3p2/4pb2/8/8/1P4PP/6K1 w - - 0 30";
    /** The same without the a2 and a7 pawns: 12 pieces. */
    private static final String KNIGHT_12 = "2N3k1/6pp/1p3p2/4pb2/8/8/1P4PP/6K1 w - - 0 30";
    private static final List<String> KNIGHT_SOLUTION = List.of("c8e7", "g8f7", "e7f5");
    /** 4p7AO for Black on a turned board: the same family. */
    private static final String KNIGHT_MIRRORED = "6k1/pp4pp/8/8/4PB2/1P3P2/P5PP/2n3K1 b - - 0 30";
    private static final List<String> KNIGHT_MIRRORED_SOLUTION = List.of("c1e2", "g1f2", "e2f4");
    /** aIyXQ: 1.Ra7+ Kf6 2.Nh5+ forks king and rook; also a knight fork, after a check. */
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
    void familiesShowOnlyPackagesOfAtLeastTenQualityPuzzles() {
        try (var application = start()) {
            fixture(application);
            PatternFamilies families = families(application);

            PatternFamilies.FamilyList fork = ready(families);
            // Knight forks with and without a check before them are one family; 1700-1899 has only three.
            assertThat(fork.families()).containsExactly(
                    new PatternFamilies.FamilySummary("knight", 21, List.of(
                            new PatternFamilies.BandSize(FROM_1500, 11),
                            new PatternFamilies.BandSize(FROM_1900, 10))),
                    new PatternFamilies.FamilySummary("pawn", 10,
                            List.of(new PatternFamilies.BandSize(FROM_1500, 10))));

            PatternFamilies.Family knight = families.family(OWNER, "fork", "knight").orElseThrow();
            assertThat(knight.packages()).containsExactly(
                    new PatternFamilies.PackageEntry(FROM_1500, 11, null),
                    new PatternFamilies.PackageEntry(FROM_1900, 10, null));

            assertThat(families.families("mateIn2")).isEmpty();
            assertThat(families.family(OWNER, "fork", "queen")).isEmpty();
            assertThat(families.family(OWNER, "fork", "not a key")).isEmpty();
        }
    }

    @Test
    void aSkewerFamilyIsTheSkeweringPieceAndWhatItGoesThrough() {
        try (var application = start()) {
            fixture(application);
            PatternFamilies.FamilyList forks = ready(families(application));
            Inserter skewers = new Inserter(application.getBean(JdbcTemplate.class), "skewer");
            for (int index = 0; index < 11; index++) {
                skewers.puzzle("2r5/8/4k3/1P1p2p1/5P2/pP3B2/P5P1/1K6 w - - 0 40",
                        List.of("f3g4", "e6e7", "g4c8"), 1600, 90);
            }
            for (int index = 0; index < 10; index++) {
                skewers.puzzle("6k1/1r3ppp/8/3q4/8/8/5PPP/3B2K1 w - - 0 1",
                        List.of("d1f3", "d5d6", "f3b7"), 1600, 90);
            }
            skewers.puzzle(NO_FORK, NO_FORK_SOLUTION, 1600, 90);
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();

            PatternFamilies families = families(application);
            assertThat(families.families("skewer").orElseThrow().families()).containsExactly(
                    new PatternFamilies.FamilySummary("bishop-king", 11, List.of(new PatternFamilies.BandSize(FROM_1500, 11))),
                    new PatternFamilies.FamilySummary("bishop-piece", 10, List.of(new PatternFamilies.BandSize(FROM_1500, 10))));
            assertThat(ready(families)).isEqualTo(forks);
            assertThat(families.family(OWNER, "pin", "bishop-king")).isEmpty();
            assertThat(families.next(OWNER, "skewer", "bishop-piece", FROM_1500).progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1600));
        }
    }

    @Test
    void aDiscoveredAttackFamilyIsThePieceBehindAndWhetherItGivesCheck() {
        try (var application = start()) {
            fixture(application);
            Inserter discovered = new Inserter(application.getBean(JdbcTemplate.class), "discoveredAttack");
            for (int index = 0; index < 12; index++) {
                discovered.puzzle("3r1rk1/pp1q1ppp/3bp3/4n3/3P1B2/2P5/P3QPPP/3R1RK1 w - - 0 16",
                        List.of("d4e5", "d6e7", "d1d7"), 1600, 90);
            }
            // A check and a double check are one family.
            for (int index = 0; index < 5; index++) {
                discovered.puzzle("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", List.of("e4f6"), 1600, 90);
                discovered.puzzle("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", List.of("e4c5"), 1600, 90);
            }
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();

            PatternFamilies families = families(application);
            assertThat(families.families("discoveredAttack").orElseThrow().families()).containsExactly(
                    new PatternFamilies.FamilySummary("rook-attack", 12, List.of(new PatternFamilies.BandSize(FROM_1500, 12))),
                    new PatternFamilies.FamilySummary("rook-check", 10, List.of(new PatternFamilies.BandSize(FROM_1500, 10))));
            assertThat(families.next(OWNER, "discoveredAttack", "rook-check", FROM_1500).progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1600));
        }
    }

    @Test
    void aPinFamilyIsThePinningPieceAndWhetherThePinWinsOrHolds() {
        try (var application = start()) {
            fixture(application);
            PatternFamilies.FamilyList forks = ready(families(application));
            Inserter pins = new Inserter(application.getBean(JdbcTemplate.class), "pin");
            for (int index = 0; index < 12; index++) {
                pins.puzzle(ROOK_WINS, ROOK_WINS_SOLUTION, 1600, 90);
            }
            long held = pins.puzzle(ROOK_HOLDS, ROOK_HOLDS_SOLUTION, 1700, 90);
            for (int index = 0; index < 10; index++) {
                pins.puzzle(ROOK_HOLDS, ROOK_HOLDS_SOLUTION, 1750, 90);
            }
            // Nine Puzzles make no package, and a Puzzle without a pin has no family.
            for (int index = 0; index < 9; index++) {
                pins.puzzle(BISHOP_WINS, BISHOP_WINS_SOLUTION, 1600, 90);
            }
            pins.puzzle(NO_FORK, NO_FORK_SOLUTION, 1600, 90);
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();

            PatternFamilies families = families(application);
            assertThat(families.families("pin").orElseThrow().families()).containsExactly(
                    new PatternFamilies.FamilySummary("rook-wins", 12, List.of(new PatternFamilies.BandSize(FROM_1500, 12))),
                    new PatternFamilies.FamilySummary("rook-holds", 11, List.of(new PatternFamilies.BandSize(FROM_1700, 11))));
            // The forks are untouched, and a family belongs to its own motif only.
            assertThat(ready(families)).isEqualTo(forks);
            assertThat(families.family(OWNER, "pin", "knight")).isEmpty();
            assertThat(families.family(OWNER, "fork", "rook-wins")).isEmpty();

            PatternFamilies.Next next = families.next(OWNER, "pin", "rook-holds", FROM_1700);
            assertThat(next.attempt().puzzleId()).isEqualTo(held);
            assertThat(next.progress()).isEqualTo(new PatternFamilies.Progress(1, 1700));
        }
        // The place survives a start, and a restart forgets it.
        try (var application = start()) {
            PatternFamilies families = families(application);
            assertThat(families.family(OWNER, "pin", "rook-holds").orElseThrow().packages().getFirst().progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1700));
            assertThat(families.restart(OWNER, "pin", "rook-holds", FROM_1700)).isTrue();
            assertThat(families.family(OWNER, "pin", "rook-holds").orElseThrow().packages().getFirst().progress())
                    .isNull();
        }
    }

    @Test
    void aPackageStartsWithTheFewestPiecesAndResumesWhereTheOwnerStopped() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            PatternFamilies families = families(application);
            ready(families);

            List<Long> served = new ArrayList<>();
            PatternFamilies.Next first = families.next(OWNER, "fork", "knight", FROM_1500);
            assertThat(first.outcome()).isEqualTo(NextOutcome.STARTED);
            assertThat(first.progress()).isEqualTo(new PatternFamilies.Progress(1, 1650));
            served.add(first.attempt().puzzleId());
            for (int count = 2; count <= 11; count++) {
                PatternFamilies.Next next = families.next(OWNER, "fork", "knight", FROM_1500);
                assertThat(next.progress().presented()).isEqualTo(count);
                served.add(next.attempt().puzzleId());
            }
            assertThat(served).containsExactlyElementsOf(fixture.knightOrder());
            assertThat(families.next(OWNER, "fork", "knight", FROM_1500).outcome())
                    .isEqualTo(NextOutcome.COMPLETE);
            assertThat(families.family(OWNER, "fork", "knight").orElseThrow().packages().getFirst().progress())
                    .isEqualTo(new PatternFamilies.Progress(11, 1570));

            // Another account keeps its own place.
            assertThat(families.next(OTHER, "fork", "knight", FROM_1500).attempt().puzzleId())
                    .isEqualTo(fixture.knightOrder().getFirst());

            assertThat(families.restart(OWNER, "fork", "knight", FROM_1500)).isTrue();
            assertThat(families.family(OWNER, "fork", "knight").orElseThrow().packages().getFirst().progress())
                    .isNull();
            assertThat(families.next(OWNER, "fork", "knight", FROM_1500).attempt().puzzleId())
                    .isEqualTo(fixture.knightOrder().getFirst());

            // A hidden package and an unknown family serve nothing.
            assertThat(families.next(OWNER, "fork", "knight", FROM_1700).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(families.next(OWNER, "fork", "queen", FROM_1500).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(families.restart(OWNER, "pin", "knight", FROM_1500)).isFalse();
        }
    }

    @Test
    void bandsFollowTheLibrarysRangeAndTheLastOneMayBeNarrower() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            StoredLibraryFilter.save(jdbc, new PuzzleLibraryFilter(1400, 1700, 500, -100, 0));
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();

            assertThat(ready(families(application)).families()).allSatisfy(family ->
                    assertThat(family.packages()).extracting(PatternFamilies.BandSize::band).isSubsetOf(
                            new PatternFamilies.Band(1400, 1600), new PatternFamilies.Band(1600, 1700)));
            // Ten pawn forks at 1600: the narrow last band.
            assertThat(families(application).family(OWNER, "fork", "pawn").orElseThrow().packages())
                    .containsExactly(new PatternFamilies.PackageEntry(new PatternFamilies.Band(1600, 1700), 10, null));
            // The former band is no longer part of the library.
            assertThat(families(application).next(OWNER, "fork", "pawn", FROM_1500).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(families(application).next(OWNER, "fork", "pawn", new PatternFamilies.Band(1600, 1700)).outcome())
                    .isEqualTo(NextOutcome.STARTED);
        }
    }

    @Test
    void aRatingOfItsOwnChangesTheBandsAndTheLibrarysRangeStays() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            StoredLibraryFilter.save(jdbc, new PuzzleLibraryFilter(1900, 2200, 500, -100, 0)
                    .withExtra(List.of(new PuzzleLibraryFilter.Range(1400, 1700))));
            application.getBean(PuzzleLevelStore.class).saveFeature(PuzzleFeature.TACTIC_PATTERNS, 1650);
            application.getBean(PuzzleCorpusStore.class).switchTo(StoredLibraryFilter.current(jdbc));

            assertThat(families(application).family(OWNER, "fork", "pawn").orElseThrow().packages())
                    .containsExactly(new PatternFamilies.PackageEntry(new PatternFamilies.Band(1600, 1700), 10, null));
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
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Inserter hanging = new Inserter(jdbc, "hangingPiece");
            String fen = "6k1/8/8/3n4/8/8/8/3Q2K1 w - - 0 1";
            hanging.puzzle(fen, List.of("d1d5"), 1599, 90);
            long wanted = hanging.puzzle(fen, List.of("d1d5"), 1600, 90);
            hanging.puzzle(fen, List.of("d1d5"), 1650, 10);
            hanging.puzzle(fen, List.of("d1d5"), 1700, 90);
            PatternFamilyStore store = application.getBean(PatternFamilyStore.class);
            var filter = new PuzzleLibraryFilter(1600, 1700, 90, 80, 200);

            // The built-in library may hold more; none of the others here belongs.
            List<Long> pending = store.pendingFingerprints("hangingPiece", 1, filter);
            assertThat(pending).contains(wanted).doesNotContain(wanted - 1, wanted + 1, wanted + 2);
            store.saveFingerprints("hangingPiece", 1, pending.stream()
                    .map(id -> new PatternFamilyStore.Fingerprint(id, "qx_q-n", 4, 1)).toList());

            assertThat(store.pendingFingerprints("hangingPiece", 1, filter)).isEmpty();
            // Older rules count as missing.
            assertThat(store.pendingFingerprints("hangingPiece", 2, filter)).isEqualTo(pending);
            StoredLibraryFilter.save(jdbc, filter);
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            assertThat(store.pendingFingerprints("hangingPiece", 1)).isEmpty();
        }
    }

    @Test
    void masteredPuzzlesAreSkippedAndAttemptsAreOrdinaryPuzzleAttempts() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("""
                    INSERT INTO training_puzzle_performance (
                        account_id, puzzle_id, list, successes, strikes, classified_at_ms, updated_at_ms
                    ) VALUES (?, ?, 'mastered', 0, 0, 0, 0)
                    """, OWNER, fixture.knightOrder().getFirst());
            PatternFamilies families = families(application);
            ready(families);

            PatternFamilies.Next next = families.next(OWNER, "fork", "knight", FROM_1500);
            assertThat(next.attempt().puzzleId()).isEqualTo(fixture.knightOrder().get(1));
            // The place counts the skipped Puzzle.
            assertThat(next.progress().presented()).isEqualTo(2);

            // Solving it updates the same Training List state as any other Puzzle.
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            PuzzleTraining.MoveResult<PuzzleTraining.Completion> result = null;
            for (int index = 0; index < KNIGHT_SOLUTION.size(); index += 2) {
                result = training.move(OWNER, next.attempt().attemptId(), KNIGHT_SOLUTION.get(index));
            }
            assertThat(result.outcome()).isEqualTo(PuzzleTraining.MoveOutcome.SOLVED);
            assertThat(training.performance(OWNER, next.attempt().puzzleId())).contains(
                    new PuzzleTraining.Performance(PuzzleTraining.TrainingList.RETIRING, 0, 0));
        }
    }

    @Test
    void fingerprintsMissingOrFromOlderRulesAreFilledOnTheNextStart() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start()) {
            fixture(application);
            ready(families(application));
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("DELETE FROM training_puzzle_family_package");
            jdbc.update("DELETE FROM training_puzzle_family_member");
            jdbc.update("DELETE FROM training_puzzle_family_fingerprint WHERE family_key = 'p-rb'");
            jdbc.update("UPDATE training_puzzle_family_fingerprint SET rules_version = 0, family_key = 'q-kr'");
        }
        assertThat(database).exists();
        try (var application = start()) {
            PatternFamilies.FamilyList fork = ready(families(application));
            assertThat(fork.families()).extracting(PatternFamilies.FamilySummary::key)
                    .containsExactly("knight", "pawn");
        }
    }

    @Test
    void stalePackagesAreRegroupedOnTheNextStartWithoutFingerprintingAgain() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            // Packages built as exact patterns before families were by forking piece, with a place in one
            // that is a group now, and in one that nothing can give any more.
            jdbc.update("DELETE FROM training_puzzle_family_member WHERE family_key <> 'n-kb'");
            jdbc.update("DELETE FROM training_puzzle_family_package WHERE family_key <> 'n-kb'");
            for (String key : List.of("n-kb", "old-family")) {
                jdbc.update("""
                        INSERT INTO training_puzzle_family_progress (
                            account_id, motif, family_key, band, last_pieces, last_plies, last_rating,
                            last_puzzle_id, presented, updated_at_ms
                        ) VALUES (?, 'fork', ?, 1500, 12, 3, 1650, 1, 1, 0)
                        """, OWNER, key);
            }
            // A marker that a fingerprint is recomputed: none should be.
            jdbc.update("UPDATE training_puzzle_family_fingerprint SET pieces = 31 WHERE family_key = 'p-rb'");
        }
        try (var application = start()) {
            assertThat(ready(families(application)).families()).extracting(PatternFamilies.FamilySummary::key)
                    .containsExactly("knight", "pawn");
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            assertThat(jdbc.queryForObject("""
                    SELECT COUNT(*) FROM training_puzzle_family_fingerprint WHERE family_key = 'p-rb' AND pieces = 31
                    """, Integer.class)).isEqualTo(10);
            // The place in a family that no longer exists is gone; the one in a group stays.
            assertThat(jdbc.queryForList(
                    "SELECT family_key FROM training_puzzle_family_progress", String.class)).containsExactly("n-kb");
        }
    }

    @Test
    void packagesFromBeforeTheGroupsGetThemOnTheNextStartAndKeepTheirPlaces() {
        try (var application = start()) {
            fixture(application);
            families(application).next(OWNER, "fork", "knight", FROM_1500);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("DELETE FROM training_puzzle_family_member WHERE family_key NOT IN ('knight', 'pawn')");
            jdbc.update("DELETE FROM training_puzzle_family_package WHERE family_key NOT IN ('knight', 'pawn')");
        }
        try (var application = start()) {
            PatternFamilies families = families(application);
            assertThat(families.groups("fork", "pawn").orElseThrow().targets())
                    .extracting(PatternFamilies.FamilySummary::key).containsExactly("p-rb");
            assertThat(families.family(OWNER, "fork", "knight").orElseThrow().packages().getFirst().progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1650));
        }
    }

    @Test
    void aFamilySplitsIntoGroupsByTargetAndByExactMoves() {
        try (var application = start()) {
            fixture(application);
            Inserter forks = new Inserter(application.getBean(JdbcTemplate.class), "fork", 1000);
            for (int index = 0; index < 9; index++) {
                forks.puzzle(ROOK_CHECK, ROOK_CHECK_SOLUTION, 1600, 90);
            }
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            PatternFamilies families = families(application);

            PatternFamilies.Groups knight = families.groups("fork", "knight").orElseThrow();
            // Nine Puzzles after a check at 1500-1699 are below the smallest package, at either level.
            assertThat(knight.targets()).containsExactly(
                    new PatternFamilies.FamilySummary("n-kb", 11, List.of(new PatternFamilies.BandSize(FROM_1500, 11))),
                    new PatternFamilies.FamilySummary("n-kr", 10, List.of(new PatternFamilies.BandSize(FROM_1900, 10))));
            assertThat(knight.exact()).containsExactly(
                    new PatternFamilies.FamilySummary("_n-kb", 11, List.of(new PatternFamilies.BandSize(FROM_1500, 11))),
                    new PatternFamilies.FamilySummary("rc.k_n-kr", 10, List.of(new PatternFamilies.BandSize(FROM_1900, 10))));
            PatternFamilies.Family family = families.family(OWNER, "fork", "knight").orElseThrow();
            assertThat(family.targetGroups()).isEqualTo(2);
            assertThat(family.exactGroups()).isEqualTo(2);
            // The groups are not families of the motif, and hold only their own family's Puzzles.
            assertThat(ready(families).families()).extracting(PatternFamilies.FamilySummary::key)
                    .containsExactly("knight", "pawn");
            assertThat(families.groups("fork", "pawn").orElseThrow().exact())
                    .extracting(PatternFamilies.FamilySummary::key).containsExactly("_p-rb");

            assertThat(families.groups("fork", "queen")).isEmpty();
            assertThat(families.groups("fork", "n-kb")).isEmpty();
            assertThat(families.groups("pin", "knight")).isEmpty();
            assertThat(families.groups("mateIn2", "knight")).isEmpty();
        }
    }

    @Test
    void aGroupIsPlayedLikeAFamilyWithItsOwnPlace() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            PatternFamilies families = families(application);
            for (String group : List.of("n-kb", "_n-kb")) {
                PatternFamilies.Next next = families.next(OWNER, "fork", group, FROM_1500);
                assertThat(next.attempt().puzzleId()).isEqualTo(fixture.knightOrder().getFirst());
                assertThat(next.progress()).isEqualTo(new PatternFamilies.Progress(1, 1650));
            }
            assertThat(families.family(OWNER, "fork", "knight").orElseThrow().packages().getFirst().progress())
                    .isNull();
            assertThat(families.restart(OWNER, "fork", "n-kb", FROM_1500)).isTrue();
            assertThat(families.family(OWNER, "fork", "n-kb").orElseThrow()).isEqualTo(new PatternFamilies.Family(
                    "fork", "n-kb", List.of(new PatternFamilies.PackageEntry(FROM_1500, 11, null)), 0, 0));
            assertThat(families.family(OWNER, "fork", "_n-kb").orElseThrow().packages().getFirst().progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1650));
            assertThat(families.next(OWNER, "fork", "n-kb", FROM_1700).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
        }
        // A start rebuilds nothing, and the place in a group is still there.
        try (var application = start()) {
            assertThat(families(application).family(OWNER, "fork", "_n-kb").orElseThrow().packages().getFirst()
                    .progress()).isEqualTo(new PatternFamilies.Progress(1, 1650));
        }
    }

    @Test
    void pinSkewerAndDiscoveredAttackFamiliesHoldTheirOwnGroups() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Inserter pins = new Inserter(jdbc, "pin");
            Inserter skewers = new Inserter(jdbc, "skewer");
            Inserter discovered = new Inserter(jdbc, "discoveredAttack");
            for (int index = 0; index < 10; index++) {
                pins.puzzle(ROOK_WINS, ROOK_WINS_SOLUTION, 1600, 90);
                pins.puzzle(ROOK_HOLDS, ROOK_HOLDS_SOLUTION, 1600, 90);
                skewers.puzzle("6k1/1r3ppp/8/3q4/8/8/5PPP/3B2K1 w - - 0 1",
                        List.of("d1f3", "d5d6", "f3b7"), 1600, 90);
                discovered.puzzle("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", List.of("e4f6"), 1600, 90);
                discovered.puzzle("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", List.of("e4c5"), 1600, 90);
            }
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            PatternFamilies families = families(application);

            assertThat(targets(families, "pin", "rook-wins")).containsExactly("r-b-w");
            assertThat(targets(families, "pin", "rook-holds")).containsExactly("r-b-h");
            assertThat(targets(families, "skewer", "bishop-piece")).containsExactly("b-q-r");
            assertThat(targets(families, "discoveredAttack", "rook-check")).containsExactly("r-n-k-c", "r-n-k-d");
            assertThat(families.groups("skewer", "bishop-piece").orElseThrow().exact())
                    .extracting(PatternFamilies.FamilySummary::key).containsExactly("b_b-q-r");
        }
    }

    @Test
    void eachNamedMateIsAFamilySplitByThePiecesInIt() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Inserter smothered = new Inserter(jdbc, "smotheredMate");
            Inserter backRank = new Inserter(jdbc, "backRankMate");
            Inserter arabian = new Inserter(jdbc, "arabianMate");
            for (int index = 0; index < 10; index++) {
                smothered.puzzle("6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1", List.of("e5f7"), 1600, 90);
                backRank.puzzle("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", List.of("a1a8"), 1600, 90);
                backRank.puzzle("4k3/5ppp/8/6B1/8/8/8/3R2K1 w - - 0 1", List.of("d1d8"), 1600, 90);
            }
            // Too few for a package.
            for (int index = 0; index < 9; index++) {
                arabian.puzzle("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", List.of("a1a8"), 1600, 90);
            }
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            PatternFamilies families = families(application);

            assertThat(families.families()).extracting(PatternFamilies.FamilyList::motif)
                    .containsExactlyElementsOf(PatternFamilies.MOTIFS);
            assertThat(families.families("smotheredMate").orElseThrow().families()).containsExactly(
                    new PatternFamilies.FamilySummary("smothered-mate", 10, List.of(new PatternFamilies.BandSize(FROM_1500, 10))));
            assertThat(families.families("arabianMate").orElseThrow().families()).isEmpty();
            assertThat(targets(families, "backRankMate", "back-rank-mate")).containsExactly("r-alone", "r-b");
            assertThat(families.next(OWNER, "backRankMate", "r-b", FROM_1500).progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1600));
            // A mate is played under its own Theme only.
            assertThat(families.family(OWNER, "smotheredMate", "back-rank-mate")).isEmpty();
            // Rows that a rebuild of the motif would remove.
            for (String motif : List.of("arabianMate", "smotheredMate")) {
                jdbc.update("INSERT INTO training_puzzle_family_member VALUES (?, 'marker', 1500, 14, 3, 1650, 1)", motif);
            }
        }
        // A start rebuilds neither a complete motif nor one too small for a package.
        try (var application = start()) {
            assertThat(application.getBean(JdbcTemplate.class).queryForList(
                    "SELECT motif FROM training_puzzle_family_member WHERE family_key = 'marker' ORDER BY motif",
                    String.class)).containsExactly("arabianMate", "smotheredMate");
            assertThat(families(application).family(OWNER, "backRankMate", "r-b").orElseThrow().packages().getFirst()
                    .progress()).isEqualTo(new PatternFamilies.Progress(1, 1600));
        }
    }

    @Test
    void anotherMotifIsAFamilySplitByThePiecesInIt() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Inserter hanging = new Inserter(jdbc, "hangingPiece");
            Inserter weakPawn = new Inserter(jdbc, "attackingF2F7");
            for (int index = 0; index < 10; index++) {
                hanging.puzzle("6k1/8/8/3n4/8/8/8/3Q2K1 w - - 0 1", List.of("d1d5"), 1600, 90);
                hanging.puzzle("6k1/8/8/3n4/8/8/8/3R2K1 w - - 0 1", List.of("d1d5"), 1600, 90);
                weakPawn.puzzle("4k3/5p2/8/7Q/8/8/8/6K1 w - - 0 1", List.of("h5f7"), 1600, 90);
            }
            application.getBean(PuzzleCategoryIndex.class).refreshCounts();
            PatternFamilies families = families(application);

            assertThat(families.families("hangingPiece").orElseThrow().families()).containsExactly(
                    new PatternFamilies.FamilySummary("hanging-piece", 20, List.of(new PatternFamilies.BandSize(FROM_1500, 20))));
            assertThat(targets(families, "hangingPiece", "hanging-piece")).containsExactly("q-n", "r-n");
            assertThat(families.groups("hangingPiece", "hanging-piece").orElseThrow().exact())
                    .extracting(PatternFamilies.FamilySummary::key).containsExactly("qxc_q-n", "rx_r-n");
            assertThat(targets(families, "attackingF2F7", "attacking-f-pawn")).containsExactly("q-p");
            assertThat(families.next(OWNER, "hangingPiece", "r-n", FROM_1500).progress())
                    .isEqualTo(new PatternFamilies.Progress(1, 1600));
        }
    }

    private static List<String> targets(PatternFamilies families, String motif, String family) {
        return families.groups(motif, family).orElseThrow().targets().stream()
                .map(PatternFamilies.FamilySummary::key).toList();
    }

    @Test
    void fingerprintsWithoutPackagesAreGroupedOnTheNextStart() {
        try (var application = start()) {
            fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            // The fill finished but the rebuild never ran.
            jdbc.update("DELETE FROM training_puzzle_family_package");
            jdbc.update("DELETE FROM training_puzzle_family_member");
        }
        try (var application = start()) {
            assertThat(ready(families(application)).families()).extracting(PatternFamilies.FamilySummary::key)
                    .containsExactly("knight", "pawn");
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
            int before = knightsFrom1500(families(application));
            application.getBean(com.chesstweek.puzzles.api.PuzzleLibrary.class).importSnapshot(
                    new com.chesstweek.puzzles.api.PuzzleLibrary.ImportRequest(imports, "lichess.csv",
                            java.time.LocalDate.of(2026, 12, 1), null, 1500, 2300, 20));

            assertThat(knightsFrom1500(families(application))).isEqualTo(before + 12);
        }
    }

    /** The knight family's 1500-1699 package size, 0 when it is not shown. */
    private static int knightsFrom1500(PatternFamilies families) {
        return ready(families).families().stream()
                .filter(family -> family.key().equals("knight"))
                .flatMap(family -> family.packages().stream())
                .filter(size -> size.band().equals(FROM_1500))
                .mapToInt(PatternFamilies.BandSize::puzzles)
                .sum();
    }

    /** The fork families; every fill has finished by the time the application or an import returns. */
    private static PatternFamilies.FamilyList ready(PatternFamilies families) {
        return families.families("fork").orElseThrow();
    }

    /** The knight 1500-1699 Puzzles in the order the package serves them. */
    private record Fixture(List<Long> knightOrder) {}

    /**
     * Replaces the fork Puzzles of the pattern index with inserted Puzzles. Knight forks at 1500-1699: one 12-piece Puzzle
     * (1650), two 13-piece (1550 and 1600), and eight 14-piece (1500 to 1570, two of them
     * mirrored), plus one below the popularity gate; at 1700-1899: three (hidden); after a check
     * (aIyXQ): ten at 1950, one at 1400 and one at 2300 (outside every band). Pawn forks: ten at
     * 1600. One fork-tagged Puzzle without a fork at 1600.
     */
    private static Fixture fixture(ConfigurableApplicationContext application) {
        JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
        jdbc.update("DELETE FROM training_puzzle_category_member");
        Inserter insert = new Inserter(jdbc, "fork");
        List<Long> order = new ArrayList<>();
        order.add(insert.puzzle(KNIGHT_12, KNIGHT_SOLUTION, 1650, 90));
        order.add(insert.puzzle(KNIGHT_13, KNIGHT_SOLUTION, 1550, 90));
        order.add(insert.puzzle(KNIGHT_13, KNIGHT_SOLUTION, 1600, 90));
        order.add(insert.puzzle(KNIGHT_14, KNIGHT_SOLUTION, 1500, 90));
        for (int rating = 1510; rating <= 1570; rating += 10) {
            order.add(rating == 1520 || rating == 1550
                    ? insert.puzzle(KNIGHT_MIRRORED, KNIGHT_MIRRORED_SOLUTION, rating, 90)
                    : insert.puzzle(KNIGHT_14, KNIGHT_SOLUTION, rating, 90));
        }
        insert.puzzle(KNIGHT_14, KNIGHT_SOLUTION, 1580, 50);
        for (int index = 0; index < 3; index++) {
            insert.puzzle(KNIGHT_14, KNIGHT_SOLUTION, 1750, 90);
        }
        for (int index = 0; index < 10; index++) {
            insert.puzzle(ROOK_CHECK, ROOK_CHECK_SOLUTION, 1950, 90);
        }
        insert.puzzle(ROOK_CHECK, ROOK_CHECK_SOLUTION, 1400, 90);
        insert.puzzle(ROOK_CHECK, ROOK_CHECK_SOLUTION, 2300, 90);
        for (int index = 0; index < 10; index++) {
            insert.puzzle(PAWN, PAWN_SOLUTION, 1600, 90);
        }
        insert.puzzle(NO_FORK, NO_FORK_SOLUTION, 1600, 90);
        StoredLibraryFilter.save(application.getBean(JdbcTemplate.class), new PuzzleLibraryFilter(1500, 2300, 90, 80, 200));
        application.getBean(PuzzleCategoryIndex.class).refreshCounts();
        return new Fixture(List.copyOf(order));
    }

    /** Inserts current Puzzles of one Theme with distinct external IDs. */
    private static final class Inserter {

        private final JdbcTemplate jdbc;
        private final String theme;
        private int next;

        Inserter(JdbcTemplate jdbc, String theme) {
            this(jdbc, theme, 1);
        }

        /** Counts its external IDs from {@code first}, beside another inserter of the same Theme. */
        Inserter(JdbcTemplate jdbc, String theme, int first) {
            this.jdbc = jdbc;
            this.theme = theme;
            this.next = first;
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

    private static PatternFamilies families(ConfigurableApplicationContext application) {
        return application.getBean(PatternFamilies.class);
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
