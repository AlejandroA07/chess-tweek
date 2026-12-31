package com.chesstweek.puzzles.application;

import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.chesstweek.puzzles.api.Tactics;

import static org.assertj.core.api.Assertions.assertThat;

/** The two choices of every tactic, read from patterns that its fingerprint rules write. */
class TacticChoicesTest {

    @ParameterizedTest(name = "{0} {1}: {2}, {3}")
    @CsvSource({
            "fork, qxc.kx_n-kq, knight,", "fork, q-kr-m, queen,",
            "pin, rc.k_r-b-w, rook, takes", "pin, b-q-h, bishop, holds",
            "skewer, b_b-k-r, bishop, king", "skewer, q-q-r, queen, piece",
            "discoveredAttack, q-n-q-a, queen, attack", "discoveredAttack, b-p-k-c, bishop, check",
            "discoveredAttack, r-n-k-d, rook, check",
            "doubleCheck, n-r, knight,", "sacrifice, qc.nx_q-mate, queen, mate", "sacrifice, r-other, rook, other",
            "attraction, r-k, rook, king", "deflection, r-k-q, king, rook", "deflection, p-k-promotion, king, pawn",
            "capturingDefender, b-n-mate, knight, bishop", "interference, n-r-q, rook, knight",
            "interference, own-k-r-p, rook, king", "clearance, n-q, queen, knight",
            "hangingPiece, qxc.k.qc_q-n, knight, queen", "trappedPiece, p-b, bishop, pawn",
            "intermezzo, nc-r, knight, check", "intermezzo, bx-n, bishop, takes", "intermezzo, q-b, queen, quiet",
            "quietMove, r-mate, rook, mate", "quietMove, p-other, pawn, other",
            "defensiveMove, rc.k.rxc.kx_p-quiet, pawn, quiet", "defensiveMove, k-check, king, check",
            "xRayAttack, r.rx_r-r, rook,", "collinearMove, b-b, bishop,", "attackingF2F7, q-p, queen,"})
    void aPatternHasItsTacticsChoices(String tactic, String fingerprint, String first, String second) {
        assertThat(TacticChoices.of(tactic, fingerprint)).contains(new TacticChoices.Choices(first, second));
    }

    @Test
    void everyTacticHasChoicesAndOtherPatternsHaveNone() {
        Set<String> known = new HashSet<>();
        for (String tactic : Tactics.TACTICS) {
            for (String pattern : new String[] {"r-k-r-a", "r-k-w", "r-mate", "r-check"}) {
                TacticChoices.of(tactic, pattern).ifPresent(choices -> known.add(tactic));
            }
            assertThat(TacticChoices.of(tactic, "x_")).as(tactic).isEmpty();
        }
        assertThat(known).containsExactlyInAnyOrderElementsOf(Tactics.TACTICS);
        assertThat(TacticChoices.of("smotheredMate", "n-alone")).isEmpty();
        assertThat(TacticChoices.of("pin", "r-b")).isEmpty();
    }
}
