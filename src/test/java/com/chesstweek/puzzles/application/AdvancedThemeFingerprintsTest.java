package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import com.chesstweek.puzzles.api.PatternFamilies;

import static org.assertj.core.api.Assertions.assertThat;

/** Fingerprints of the advanced Themes, of Lichess Puzzles checked by hand on a board. */
class AdvancedThemeFingerprintsTest {

    private static final String BACK_RANK = "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1";

    static Stream<Arguments> puzzles() {
        return Stream.of(
            Arguments.of("attraction", "r-k", "01DJq", "8/6p1/5bk1/N6p/8/1P6/6PP/3rRK2 b - - 2 45",
                    "d1e1 f1e1 f6c3 e1d1 c3a5"),
            Arguments.of("clearance", "r-p", "00PHg", "R7/P4p2/7p/q3k1n1/5R2/7P/5PK1/8 w - - 3 47",
                    "a8e8 e5f4 a7a8q a5a8 e8a8"),
            Arguments.of("collinearMove", "b-b", "1fqNt", "8/4kB1R/1p1pbp2/p7/8/4P2P/r7/5K2 w - - 0 32",
                    "f7g8 e7e8 g8e6"),
            Arguments.of("defensiveMove", "rc.k.rxc.kx_p-quiet", "00G81", "3r4/5k2/p4Pp1/2K3Pp/2R5/P7/8/8 b - - 0 51",
                    "d8c8 c5d4 c8c4 d4c4 h5h4"),
            Arguments.of("defensiveMove", "pc.k.p=q.rxc_k-check", "01Jpm", "5R2/8/p5pp/2B5/5b1P/P3p3/8/3K1k2 b - - 3 46",
                    "e3e2 d1c2 e2e1q f8f4 f1g2"),
            Arguments.of("deflection", "r-k-q", "00AoZ", "8/1R6/p1pk4/2q3bp/1QP5/P7/KP6/3r4 w - - 3 45",
                    "b7d7 d6d7 b4c5"),
            Arguments.of("deflection", "p-k-promotion", "01Jpm", "5R2/8/p5pp/2B5/5b1P/P3p3/8/3K1k2 b - - 3 46",
                    "e3e2 d1c2 e2e1q f8f4 f1g2"),
            Arguments.of("discoveredCheck", "bc.k_b-r", "02yoc", "4k3/7R/1pp3r1/8/Pr5p/1B3K2/1PP5/8 w - - 3 51",
                    "b3f7 e8e7 f7g6"),
            Arguments.of("interference", "r-r-n", "0TgmV", "8/1kp1n2r/1p2PR2/6K1/5P2/8/P7/8 w - - 0 56",
                    "f6f7 h7h2 f7e7"),
            Arguments.of("interference", "own-k-r-p", "02F4S", "8/4n1k1/4P3/3p2PP/rp1P4/3K4/P4R2/8 b - - 1 47",
                    "a4a3 d3c2 a3a2 c2b3 a2f2"),
            Arguments.of("intermezzo", "nc-r", "0ESey", "6k1/3b2p1/p4r2/8/6N1/8/P3rPP1/4R1K1 w - - 0 32",
                    "g4f6 g8f7 e1e2"),
            Arguments.of("quietMove", "p-other", "00MWz", "8/8/2B5/4pK2/3k1pPp/7P/8/6n1 w - - 4 58",
                    "g4g5 g1e2 g5g6"),
            Arguments.of("xRayAttack", "r.rx_r-r", "069H6", "3r2k1/1r1P1pp1/7p/8/8/8/6PP/2RR3K w - - 1 35",
                    "c1c8 b7d7 c8d8 d7d8 d1d8"),
            Arguments.of("zugzwang", "k.k.kx.k.k_k-other", "04zcb", "8/8/8/kPp1p1p1/p1P1P1Pp/7P/1K6/8 w - - 1 48",
                    "b2a3 a5b6 a3a4 b6c7 a4a5"));
    }

    @ParameterizedTest(name = "{0} {2}: {1}")
    @MethodSource("puzzles")
    void namesThePiecesWhereLichessFindsTheTheme(String theme, String key, String id, String fen, String solution) {
        assertThat(key(theme, fen, solution.split(" "))).contains(key);
    }

    @Test
    void theMovingPieceMayAlsoGiveTheDiscoveredCheck() {
        assertThat(key("discoveredCheck", "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4f6")).contains("n-r");
    }

    @Test
    void aSolutionWithoutTheThemeHasNoFamily() {
        for (String theme : PatternFamilies.ADVANCED_THEMES) {
            if (!theme.equals("zugzwang")) {
                assertThat(key(theme, BACK_RANK, "a1a8")).as(theme).isEmpty();
            }
        }
        // The rook on d7 is taken, but the queen on c5 keeps its guard on b6.
        assertThat(key("deflection", "8/1R6/ppp1k3/2q3bp/1QP5/P7/KP6/3r4 w - - 3 45", "b7e7", "e6e7", "b4c5")).isEmpty();
        // The rook that is taken after the check could not be taken before it.
        assertThat(key("intermezzo", "6k1/3b2p1/p4r2/8/6N1/8/P3rPP1/5RK1 w - - 0 32", "g4f6", "g8f7", "f6d7")).isEmpty();
        // The pawn attacks a bishop, so its move is not quiet, and the last move never counts.
        assertThat(key("quietMove", "8/8/2B2b2/4pK2/3k1pPp/7P/8/6n1 w - - 4 58", "g4g5", "g1e2", "g5g6")).isEmpty();
    }

    @Test
    void everyThemeHasRulesAndAnUnplayableSolutionHasNoFamily() {
        for (String theme : PatternFamilies.ADVANCED_THEMES) {
            PatternFingerprint result = AdvancedThemeFingerprints.of(theme, BACK_RANK, List.of("a1b8"));
            assertThat(result.familyKey()).as(theme).isEmpty();
            assertThat(result.pieces()).isEqualTo(6);
            assertThat(result.plies()).isEqualTo(1);
            assertThat(PatternFamilies.themeFamily(theme)).matches(PatternFamilies.FAMILY_KEY_PATTERN);
        }
    }

    private static Optional<String> key(String theme, String fen, String... solution) {
        return AdvancedThemeFingerprints.of(theme, fen, List.of(solution)).familyKey();
    }
}
