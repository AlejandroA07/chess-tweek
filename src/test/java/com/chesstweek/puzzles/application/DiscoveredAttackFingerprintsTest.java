package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Discovered attack fingerprints, mostly of real Lichess Puzzles (named by their ID), checked by hand
 * on a board. The key names the moves up to the one that opens the line, the line's piece, the piece
 * that moved, the piece attacked, and whether it is a check, a double check, or an attack.
 */
class DiscoveredAttackFingerprintsTest {

    @Test
    void aMoveThatOpensTheLineToAPieceTakenNext() {
        // 2n0nA: 1.Nf6+ gxf6 2.Qxh7: the knight on e4 stood between the queen on d3 and h7.
        PatternFingerprint result = DiscoveredAttackFingerprints.of(
                "r2q1rk1/1p2bppp/p7/4p3/2P1Npb1/1P1Q4/P1B2PPP/R4RK1 w - - 0 21", List.of("e4f6", "g7f6", "d3h7"));
        assertThat(result.familyKey()).contains("nc_q-n-p-a");
        assertThat(result.pieces()).isEqualTo(25);
        assertThat(result.plies()).isEqualTo(3);

        // OlBmB: 1.dxe5 Be7 2.Rxd7: the pawn on d4 stood between the rook on d1 and the queen on d7.
        assertThat(key("3r1rk1/pp1q1ppp/3bp3/4n3/3P1B2/2P5/P3QPPP/3R1RK1 w - - 0 16", "d4e5", "d6e7", "d1d7"))
                .contains("px_r-p-q-a");
    }

    @Test
    void aMoveThatUncoversACheck() {
        // wlxFc: 1...Ne4+ 2.Ke1 Nxd2+: the knight leaves the e-file, so the queen on e8 gives check.
        assertThat(key("4q1k1/1p3pp1/p4n1p/2pP1P2/N5P1/P6P/1B1Q1K2/5B2 b - - 0 30", "f6e4", "f2e1", "e4d2"))
                .contains("nc.k.nxc_q-n-k-c");
        // Knight and rook both give check.
        assertThat(key("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4f6")).contains("nc_r-n-k-d");
    }

    @Test
    void theSamePatternForTheOtherColourIsTheSameFamily() {
        // OlBmB with the colours swapped and the board turned.
        assertThat(key("3r1rk1/p3qppp/2p5/3p1b2/4N3/3BP3/PP1Q1PPP/3R1RK1 b - - 0 16", "d5e4", "d3e2", "d8d2"))
                .contains("px_r-p-q-a");
    }

    @Test
    void castlingOrNoOpenedLineOrAnUnplayableSolutionHasNoFamily() {
        // HS9Ej: 1.Nxd6 Kxd6 2.O-O-O+: castling brings the rook to the line and opens none.
        assertThat(key("r5nr/4k2p/p2b1pp1/1Nn1p3/4P3/4BP2/PPP2P1P/R3K1R1 w Q - 0 17", "b5d6", "e7d6", "e1c1"))
                .isEmpty();
        // lDWH9: 1.Qxg7+ Kxg7 2.gxf3 opens no line.
        assertThat(key("5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27", "b2g7", "g8g7", "g2f3")).isEmpty();
        assertThat(key("4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4f6", "a8a1")).isEmpty();
    }

    private static Optional<String> key(String fen, String... solution) {
        return DiscoveredAttackFingerprints.of(fen, List.of(solution)).familyKey();
    }
}
