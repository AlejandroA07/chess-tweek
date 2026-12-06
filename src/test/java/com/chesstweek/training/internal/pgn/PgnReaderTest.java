package com.chesstweek.training.internal.pgn;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PgnReaderTest {

    @Test
    void splitsGamesOnlyAtHeadersOutsideCommentsAndReadsTheirStarts() {
        var games = PgnGames.split("""
                [Event "One"]
                1. e4 { a comment with
                [Event "Not a header"] inside } e5 *

                [Event "Two"]
                [FEN "8/P7/8/8/8/8/k7/7K w - - 0 1"]
                1. a8Q *

                [Variant "Chess960"]
                1. e4 *

                [FEN "not a fen"]
                1. e4 *
                """);

        assertThat(games).hasSize(4);
        assertThat(games.get(0).headers()).containsEntry("Event", "One").doesNotContainKey("Not a header");
        assertThat(games.get(0).start()).map(start -> start.fen()).contains(PgnGames.START_FEN);
        assertThat(games.get(1).start()).map(start -> start.fen()).contains("8/P7/8/8/8/8/k7/7K w - - 0 1");
        assertThat(games.get(2).start()).isEmpty();
        assertThat(games.get(3).start()).isEmpty();
    }

    @Test
    void readsCommentsBracketsMovesAndTheResultSkippingNumbersGlyphsAndLineComments() {
        var tokens = new PgnTokens("1. e4 $1 {Best} (1. d4 ; a line comment (\n d5) 1... e5!? 2.Nf3 1-0");

        assertThat(all(tokens)).containsExactly(
                "MOVE e4", "COMMENT Best", "OPEN (", "MOVE d4", "MOVE d5", "CLOSE )", "MOVE e5!?", "MOVE Nf3", "RESULT 1-0");
    }

    @Test
    void skipsANestedSideLine() {
        var tokens = new PgnTokens("(1. d4 (1. c4 {x)} e5) d5) e5");
        tokens.next();

        tokens.skipSideLine();

        assertThat(all(tokens)).containsExactly("MOVE e5");
    }

    @Test
    void writesMovesAsStandardSan() {
        assertThat(PgnTokens.san("0-0")).contains("O-O");
        assertThat(PgnTokens.san("0-0-0+")).contains("O-O-O+");
        assertThat(PgnTokens.san("a8Q")).contains("a8=Q");
        assertThat(PgnTokens.san("Nf3!?")).contains("Nf3");
        assertThat(PgnTokens.san("castle")).isEmpty();
    }

    @Test
    void cleansComments() {
        assertThat(PgnComments.clean("Plan [%csl Ge4] \u0007ok", 4000)).isEqualTo("Plan ok");
        assertThat(PgnComments.clean(" [%cal Ga1a2] ", 4000)).isNull();
        assertThat(PgnComments.clean("x".repeat(5000), 4000)).hasSize(4000);
    }

    private static List<String> all(PgnTokens tokens) {
        var all = new ArrayList<String>();
        PgnTokens.Token token;
        while ((token = tokens.next()) != null) {
            all.add(token.kind() + " " + token.text());
        }
        return all;
    }
}
