package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Skewer fingerprints, mostly of real Lichess Puzzles (named by their ID), checked by hand on a board. The key names the
 * moves up to the skewer, the skewering piece, the piece in front, and the piece behind it.
 */
class SkewerFingerprintsTest {

    @Test
    void aCheckThatWinsThePieceBehindTheKing() {
        // It3jM: 1.Bg4+ Ke7 2.Bxc8 takes the rook that stood behind the king on e6.
        PatternFingerprint result = SkewerFingerprints.of(
                "2r5/8/4k3/1P1p2p1/5P2/pP3B2/P5P1/1K6 w - - 0 40", List.of("f3g4", "e6e7", "g4c8"));

        assertThat(result.familyKey()).contains("bc_b-k-r");
        assertThat(result.pieces()).isEqualTo(12);
        assertThat(result.plies()).isEqualTo(3);
    }

    @Test
    void theSkewerCanComeAfterOtherMovesOrBeUncovered() {
        // aQGRl: the rooks come off on f8 first; then 4.Rg8+ Kh6 5.Rxg5 wins the queen.
        assertThat(key("3r1rk1/pbb4p/8/1p1pP1q1/6B1/7P/PP3QPK/2R2R2 w - - 0 28",
                "g4e6", "g8h8", "f2f8", "d8f8", "f1f8", "h8g7", "f8g8", "g7h6", "g8g5"))
                .contains("bc.k.qxc.rx.rxc.k.rc_r-k-q");
        // XPg39: 1.Nxd5+ opens the queen's line from g5 through the king on e7 to the rook on d8.
        assertThat(key("3r3r/1p2kp1p/p3bNp1/3pPpQ1/2pP4/6P1/Pq4BP/3R2K1 w - - 0 27", "f6d5", "e7f8", "g5d8"))
                .contains("nxc_q-k-r");
    }

    @Test
    void aQueenCanStandInFront() {
        // The queen on d5 leaves the bishop's line, and the rook behind it on b7 is taken.
        assertThat(key("6k1/1r3ppp/8/3q4/8/8/5PPP/3B2K1 w - - 0 1", "d1f3", "d5d6", "f3b7")).contains("b_b-q-r");
    }

    @Test
    void theSameSkewerForTheOtherColourIsTheSameFamily() {
        // It3jM with the colours swapped and the board turned.
        assertThat(key("1k6/p5p1/Pp3b2/5p2/1p1P2P1/4K3/8/2R5 b - - 0 40", "f6g5", "e3e2", "g5c1")).contains("bc_b-k-r");
    }

    @Test
    void aPuzzleWithoutASkewerOrWithAnUnplayableSolutionHasNoFamily() {
        // lDWH9: 1.Qxg7+ Kxg7 2.gxf3 skewers nothing.
        assertThat(key("5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27", "b2g7", "g8g7", "g2f3")).isEmpty();
        // A rook in front of a queen is the shape of a pin: in a skewer the front piece is worth more.
        assertThat(key("6k1/1q3ppp/8/3r4/8/8/5PPP/3B2K1 w - - 0 1", "d1f3", "d5d6", "f3b7")).isEmpty();
        assertThat(key("2r5/8/4k3/1P1p2p1/5P2/pP3B2/P5P1/1K6 w - - 0 40", "f3g4", "a8a1")).isEmpty();
    }

    private static Optional<String> key(String fen, String... solution) {
        return SkewerFingerprints.of(fen, List.of(solution)).familyKey();
    }
}
