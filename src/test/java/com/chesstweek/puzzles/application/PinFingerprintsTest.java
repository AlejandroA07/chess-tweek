package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Pin fingerprints of real Lichess Puzzles, each checked by hand on a board. The key names the moves
 * up to the pin, the pinning piece, the pinned piece, and whether the pin wins it or holds it.
 */
class PinFingerprintsTest {

    @Test
    void aPinnedPieceWorthMoreThanThePinningPieceIsWon() {
        // 00LNH: 1...Bf5 pins the queen on c2 to the king on b1; 2.Qxf5 gxf5.
        ForkFingerprints.Result result = PinFingerprints.of(
                "1k2r3/pp2r2p/2pqbpp1/3n4/3P1p2/1B3N1P/PPQB1PP1/1K1RR3 b - - 3 22",
                List.of("e6f5", "c2f5", "g6f5"));

        assertThat(result.familyKey()).contains("b_b-q-w");
        assertThat(result.pieces()).isEqualTo(26);
        assertThat(result.plies()).isEqualTo(3);
    }

    @Test
    void anUndefendedPinnedPieceIsWon() {
        // 02fsg: 1.Rd1 pins the bishop on d4 to the king on d7; 1...Ke6 2.Rxd4.
        assertThat(key("6r1/1p1k3p/8/1p4p1/3b4/1P2N1B1/2P3PP/1b2R1K1 w - - 6 23", "e1d1", "d7e6", "d1d4"))
                .contains("r_r-b-w");
        // 05m8V: 1...Qc5 pins the knight on d4 to the king on g1; 2.Nxe4 Qxd4+.
        assertThat(key("rn2k2r/1b1pqpp1/p3p3/1p2P2p/3N1Pn1/2NB4/PPP1Q1PP/R4RK1 b kq - 1 12", "e7c5", "c3e4", "c5d4"))
                .contains("q_q-n-w");
    }

    @Test
    void aPinnedPieceThatCannotTakeIsHeld() {
        // 00zqB: the rook on g1 already pins the bishop on g6, so 1.Qh7+ cannot be answered by Bxh7.
        assertThat(key("3r1rk1/pp6/5pb1/5q2/2p5/P2P4/1PP4Q/2K3RR w - - 0 28", "h2h7"))
                .contains("qc_r-b-h");
        // 00Se9: 1.Ne7+ stands safe, because the queen on d5 pins the rook on f7.
        assertThat(key("5rk1/pp1n1r2/3p2N1/2pQ4/2P5/4P1P1/qP2KPP1/7R w - - 2 25", "g6e7", "g8g7", "d5g5"))
                .contains("nc_q-r-h");
        // 08Wvp: the bishop on b5 pins the knight on c6, which cannot take the rook on e5.
        assertThat(key("2r1k2r/1p3ppp/2nbb3/1B1pR3/P2p3q/8/3B1PP1/RN1Q2K1 w k - 2 21", "d2g5", "h4f2", "g1f2"))
                .contains("b_b-n-h");
    }

    @Test
    void theSamePinForTheOtherColourIsTheSameFamily() {
        // 02fsg with the colours swapped and the board turned.
        assertThat(key("1B2r1k1/2p3pp/1p2n1b1/3B4/1P4P1/8/1P1K3P/6R1 b - - 6 23", "e8d8", "d2e3", "d8d5"))
                .contains("r_r-b-w");
    }

    @Test
    void aPuzzleWithoutAUsedPinOrWithAnUnplayableSolutionHasNoFamily() {
        // lDWH9: 1.Qxg7+ Kxg7 2.gxf3 pins nothing.
        assertThat(key("5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27", "b2g7", "g8g7", "g2f3")).isEmpty();
        assertThat(key("6r1/1p1k3p/8/1p4p1/3b4/1P2N1B1/2P3PP/1b2R1K1 w - - 6 23", "e1d1", "a8a1")).isEmpty();
    }

    private static Optional<String> key(String fen, String... solution) {
        return PinFingerprints.of(fen, List.of(solution)).familyKey();
    }
}
