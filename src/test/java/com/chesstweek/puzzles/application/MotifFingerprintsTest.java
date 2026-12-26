package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.chesstweek.puzzles.api.PatternFamilies;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Fingerprints of the motifs that are one family each, of small positions checked by hand on a board. The
 * key names moves of the solution and the pieces in the pattern.
 */
class MotifFingerprintsTest {

    private static final String BACK_RANK = "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1";

    @Test
    void anAdvancedPawnReachesTheLastTwoRanks() {
        assertThat(key("advancedPawn", "6k1/8/P7/8/8/8/8/6K1 w - - 0 1", "a6a7")).contains("p-step");
        assertThat(key("advancedPawn", "6k1/8/8/8/8/p7/8/6K1 b - - 0 1", "a3a2")).contains("p-step");
        assertThat(key("advancedPawn", "1r4k1/P7/8/8/8/8/8/6K1 w - - 0 1", "a7b8q")).contains("px-q");
        assertThat(key("advancedPawn", "6k1/8/P7/8/8/8/8/R5K1 w - - 0 1", "a1b1", "g8h7", "a6a7")).contains("r.k_p-step");
        assertThat(key("advancedPawn", "6k1/8/8/P7/8/8/8/6K1 w - - 0 1", "a5a6")).isEmpty();
    }

    @Test
    void anAttackOnTheWeakPawnNamesWhatTakesAndWhatIsTaken() {
        assertThat(key("attackingF2F7", "4k3/5p2/8/7Q/8/8/8/6K1 w - - 0 1", "h5f7")).contains("q-p");
        assertThat(key("attackingF2F7", "6k1/8/8/8/7q/8/5P2/4K3 b - - 0 1", "h4f2")).contains("q-p");
        assertThat(key("attackingF2F7", BACK_RANK, "a1a8")).isEmpty();
    }

    @Test
    void aDefenderIsTakenForWhatItGuards() {
        // The knight on f6 guards the bishop on d5.
        assertThat(key("capturingDefender", "6k1/7p/5n2/3b2B1/8/8/8/3Q2K1 w - - 0 1", "g5f6", "h7h5", "d1d5"))
                .contains("b-n-b");
        // The knight on f6 guards h7, where the queen mates.
        assertThat(key("capturingDefender", "5rk1/p4pp1/5n2/6B1/8/3Q4/2B5/6K1 w - - 0 1", "g5f6", "a7a6", "d3h7"))
                .contains("b-n-mate");
        // The knight on b8 guards nothing that is taken next.
        assertThat(key("capturingDefender", "1n4k1/7p/8/3b4/8/8/7B/3Q2K1 w - - 0 1", "h2b8", "h7h5", "d1d5")).isEmpty();
    }

    @Test
    void aDoubleCheckNamesThePieceThatMovesFirst() {
        assertThat(key("doubleCheck", "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4f6")).contains("n-r");
        assertThat(key("doubleCheck", BACK_RANK, "a1a8")).isEmpty();
    }

    @Test
    void aHangingPieceKeepsTheWholeSolution() {
        assertThat(key("hangingPiece", "6k1/8/8/3n4/8/8/8/3Q2K1 w - - 0 1", "d1d5", "g8h8", "d5d8"))
                .contains("qxc.k.qc_q-n");
        assertThat(key("hangingPiece", BACK_RANK, "a1a8")).isEmpty();
    }

    @Test
    void aSacrificeIsTheBestPieceGivenUp() {
        // Morphy's opera game: the queen is given up on b8.
        assertThat(key("sacrifice", "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16", "b3b8", "d7b8", "d1d8"))
                .contains("qc.nx_q-mate");
        assertThat(key("sacrifice", "k7/p7/8/8/8/8/1Q6/R5K1 w - - 0 1", "a1a7", "a8a7", "b2a3"))
                .contains("rxc.kx_r-other");
        assertThat(key("sacrifice", BACK_RANK, "a1a8")).isEmpty();
    }

    @Test
    void aTrappedPieceIsLostWhereverItGoes() {
        // The bishop on a7 has b8, which the rook guards, and the pawn on b6, which another pawn guards.
        String trapped = "r5k1/Bpp5/8/8/8/8/8/6K1 b - - 0 1";
        assertThat(key("trappedPiece", trapped, "b7b6", "g1f1", "a8a7")).contains("p-b");
        assertThat(key("trappedPiece", trapped, "b7b6", "a7b8", "a8b8")).contains("p-b");
        // Without the pawn on c7 the bishop takes on b6 and is safe.
        assertThat(key("trappedPiece", "r5k1/Bp6/8/8/8/8/8/6K1 b - - 0 1", "b7b6", "g1f1", "a8a7")).isEmpty();
    }

    @Test
    void anAttackNamesThePiecesTheSolverMoves() {
        for (String theme : List.of("exposedKing", "kingsideAttack", "queensideAttack")) {
            assertThat(key(theme, BACK_RANK, "a1a8")).contains("rc_r-mate");
            assertThat(key(theme, "6k1/8/8/8/8/8/Q7/R5K1 w - - 0 1", "a2g2", "g8h8", "a1a8")).contains("qc.k.rc_qr-other");
        }
    }

    @Test
    void everyOtherMotifHasRulesAndAnUnplayableSolutionHasNoFamily() {
        for (String theme : PatternFamilies.OTHER_MOTIFS) {
            PatternFingerprint result = MotifFingerprints.of(theme, BACK_RANK, List.of("a1b8"));
            assertThat(result.familyKey()).as(theme).isEmpty();
            assertThat(result.pieces()).isEqualTo(6);
            assertThat(result.plies()).isEqualTo(1);
            assertThat(PatternFamilies.themeFamily(theme)).matches(PatternFamilies.FAMILY_KEY_PATTERN);
        }
    }

    private static Optional<String> key(String theme, String fen, String... solution) {
        return MotifFingerprints.of(theme, fen, List.of(solution)).familyKey();
    }
}
