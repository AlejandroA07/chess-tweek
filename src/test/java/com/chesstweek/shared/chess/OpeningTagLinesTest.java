package com.chesstweek.shared.chess;

import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class OpeningTagLinesTest {

    private static final OpeningTagLines LINES = OpeningTagLines.bundled();

    @Test
    void findsTheShortestLineOfAnOpeningAndOfAVariation() {
        assertThat(moves("Caro-Kann_Defense")).containsExactly("e2e4", "c7c6");
        assertThat(moves("Caro-Kann_Defense_Advance_Variation"))
                .containsExactly("e2e4", "c7c6", "d2d4", "d7d5", "e4e5");
        assertThat(moves("Queens_Pawn_Game_London_System")).startsWith("d2d4").contains("c1f4");
        assertThat(LINES.line("Caro-Kann_Defense_Other_variations")).isEmpty();
        assertThat(LINES.line("No_Such_Opening")).isEmpty();
    }

    private static List<String> moves(String tag) {
        return LINES.line(tag).orElseThrow().moves();
    }
}
