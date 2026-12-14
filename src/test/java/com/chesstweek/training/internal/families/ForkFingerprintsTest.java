package com.chesstweek.training.internal.families;

import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Fork fingerprints of real Lichess Puzzles, each checked by hand on a board. The key names the
 * moves before the fork (piece, capture, check), the forking piece, and what it forks.
 */
class ForkFingerprintsTest {

    @Test
    void aDirectForkIsNamedByTheForkingPieceAndItsTargets() {
        // 4p7AO: 1.Ne7+ forks the king and the loose bishop on f5; 1...Kf7 2.Nxf5.
        ForkFingerprints.Result result = ForkFingerprints.of(
                "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30",
                List.of("c8e7", "g8f7", "e7f5"));

        assertThat(result.familyKey()).contains("n-kb");
        // Counted by hand: N k, p p p, p p, p b, P P P P, K.
        assertThat(result.pieces()).isEqualTo(14);
        assertThat(result.plies()).isEqualTo(3);
    }

    @Test
    void theMovesBeforeTheForkArePartOfTheKey() {
        // aIyXQ: 1.Ra7+ Kf6 2.Nh5+ forks the king and the rook on g7; 2...Kg6 3.Nxg7.
        assertThat(ForkFingerprints.of(
                "8/4k1r1/8/8/2r2N2/6PK/R7/8 w - - 3 52",
                List.of("a2a7", "e7f6", "f4h5", "f6g6", "h5g7")).familyKey())
                .contains("rc.k_n-kr");
    }

    @Test
    void theSameForkForTheOtherColourOnAMirroredBoardIsTheSameFamily() {
        // 4p7AO with the colours swapped and the board turned: Black plays 1...Ne2+ and 2...Nxf4.
        assertThat(ForkFingerprints.of(
                "6k1/pp4pp/8/8/4PB2/1P3P2/P5PP/2n3K1 b - - 0 30",
                List.of("c1e2", "g1f2", "e2f4")).familyKey())
                .contains("n-kb");
    }

    @Test
    void aForkWonBackOnTheForkSquareCounts() {
        // P2udC: 1...c4 forks the rook on d3 and the bishop on b3; 2.Bxc4 bxc4 wins the bishop.
        assertThat(ForkFingerprints.of(
                "3r4/3r1pk1/3p2p1/1ppQ3p/4P2q/1BPR2R1/PP6/6K1 b - - 3 31",
                List.of("c5c4", "b3c4", "b5c4")).familyKey())
                .contains("p-rb");
    }

    @Test
    void aForkThatWinsByMateHasItsOwnFamily() {
        // WYo2P: 1...Rc1+ checks the king and hits the bishop on a1; 2.Kh2 Rh1#.
        assertThat(ForkFingerprints.of(
                "2r3k1/5p1p/3R4/1p1P3P/1n1Nb3/6P1/5P2/B5K1 b - - 0 33",
                List.of("c8c1", "g1h2", "c1h1")).familyKey())
                .contains("r-kb-m");
    }

    @Test
    void aSolutionThatEndsWithTheForkCounts() {
        // A213T: 1.Rxe4 Qc7 2.d6 forks the queen on c7 and the bishop on e7.
        assertThat(ForkFingerprints.of(
                "3r1rk1/pp2bppp/5p2/3P4/2N1bq2/3Q4/PP3P1P/K2RR3 w - - 0 23",
                List.of("e1e4", "f4c7", "d5d6")).familyKey())
                .contains("rx.q_p-qb");
    }

    @Test
    void aPuzzleWithoutAForkHasNoFamily() {
        // lDWH9: 1.Qxg7+ Kxg7 2.gxf3 attacks only one worthwhile piece at a time.
        ForkFingerprints.Result result = ForkFingerprints.of(
                "5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27",
                List.of("b2g7", "g8g7", "g2f3"));

        assertThat(result.familyKey()).isEmpty();
        assertThat(result.plies()).isEqualTo(3);
    }

    @Test
    void anUnplayableSolutionHasNoFamily() {
        assertThat(ForkFingerprints.of(
                "5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27",
                List.of("a1a8", "g8g7")).familyKey()).isEmpty();
    }
}
