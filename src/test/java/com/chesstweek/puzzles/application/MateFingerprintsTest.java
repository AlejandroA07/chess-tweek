package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mate fingerprints of positions checked by hand on a board. The key names the moves before the mate, the
 * piece that mates, and the kinds of piece that help it.
 */
class MateFingerprintsTest {

    @Test
    void aPieceCanMateAlone() {
        // The king's own pieces take every square the mating piece leaves open.
        assertThat(key("6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1", "e5f7")).contains("n-alone");
        // h8 is behind the king on the rook's line, so the rook guards it too.
        PatternFingerprint backRank = MateFingerprints.of("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", List.of("a1a8"));
        assertThat(backRank.familyKey()).contains("r-alone");
        assertThat(backRank.pieces()).isEqualTo(6);
        assertThat(backRank.plies()).isEqualTo(1);
    }

    @Test
    void aHelperGuardsASquareTheMatingPieceLeavesOpen() {
        // The bishop guards e7 and protects the rook on d8.
        assertThat(key("4k3/5ppp/8/6B1/8/8/8/3R2K1 w - - 0 1", "d1d8")).contains("r-b");
        // The king guards g7 and h7.
        assertThat(key("7k/8/6K1/8/8/8/8/R7 w - - 0 1", "a1a8")).contains("r-k");
        // A knight far from the king helps with nothing.
        assertThat(key("6k1/5ppp/8/8/8/8/8/RN4K1 w - - 0 1", "a1a8")).contains("r-alone");
    }

    @Test
    void theMovesBeforeTheMateComeFirst() {
        // Morphy's opera game, 1858: 16.Qb8+ Nxb8 17.Rd8 mate.
        assertThat(key("4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16", "b3b8", "d7b8", "d1d8"))
                .contains("qc.nx_r-b");
    }

    @Test
    void theMatingPieceIsTheOneThatGivesCheck() {
        // The bishop leaves the back rank and the rook behind it mates.
        assertThat(key("RB4k1/5ppp/8/8/8/8/8/6K1 w - - 0 1", "b8e5")).contains("r-alone");
        // A promoted pawn mates as its new piece.
        assertThat(key("6k1/P4ppp/8/8/8/8/8/6K1 w - - 0 1", "a7a8q")).contains("q-alone");
    }

    @Test
    void theSameMateForTheOtherColourHasTheSameKey() {
        assertThat(key("3r2k1/8/8/8/6b1/8/5PPP/4K3 b - - 0 1", "d8d1")).contains("r-b");
    }

    @Test
    void aSolutionThatDoesNotMateOrCannotBePlayedHasNoFamily() {
        assertThat(key("6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1", "a1a8")).isEmpty();
        assertThat(key("7k/8/6K1/8/8/8/8/R7 w - - 0 1", "a1b8")).isEmpty();
        assertThat(key("7k/8/6K1/8/8/8/8/R7 w - - 0 1")).isEmpty();
        // Stalemate is not mate.
        assertThat(key("7k/8/5K2/8/8/8/8/1Q6 w - - 0 1", "b1g6")).isEmpty();
    }

    private static Optional<String> key(String fen, String... solution) {
        return MateFingerprints.of(fen, List.of(solution)).familyKey();
    }
}
