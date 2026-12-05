package com.chesstweek.training.internal.repertoire;

import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RepertoirePgnTest {

    @Test
    void readsSideLinesNestedLinesAndCommentsOnThePositionsTheyFollow() {
        var parsed = RepertoirePgn.parse("""
                [Event "London"]

                {Intro} 1. d4 d5 {Classical} (1... Nf6 {Indian} 2. Bf4 (2. c4 e6) 2... g6) 2. Bf4 Nf6 3. e3 *
                """);

        assertThat(parsed.games()).hasSize(1);
        assertThat(parsed.illegalLines()).isZero();
        var root = parsed.games().getFirst();
        assertThat(root.comment).isEqualTo("Intro");
        var d4 = only(root);
        assertThat(d4.san()).isEqualTo("d4");
        assertThat(sans(d4.child())).containsExactly("d5", "Nf6");
        var d5 = d4.child().children.get(0).child();
        assertThat(d5.comment).isEqualTo("Classical");
        var nf6 = d4.child().children.get(1).child();
        assertThat(nf6.comment).isEqualTo("Indian");
        assertThat(sans(nf6)).containsExactly("Bf4", "c4");
        assertThat(sans(nf6.children.get(0).child())).containsExactly("g6");
        assertThat(sans(nf6.children.get(1).child())).containsExactly("e6");
        assertThat(sans(d5)).containsExactly("Bf4");
        assertThat(sans(only(d5).child())).containsExactly("Nf6");
    }

    @Test
    void stopsOnlyTheLineWithAnIllegalMoveAndKeepsTheRest() {
        var parsed = RepertoirePgn.parse("1. e4 c6 (1... e5 2. Ke3 Nf6) 2. d4 d5 *");

        assertThat(parsed.illegalLines()).isEqualTo(1);
        var e4 = only(parsed.games().getFirst()).child();
        assertThat(sans(e4)).containsExactly("c6", "e5");
        assertThat(e4.children.get(1).child().children).isEmpty();
        assertThat(sans(e4.children.get(0).child())).containsExactly("d4");
    }

    @Test
    void readsSeveralGamesCastlingWithZerosAndPromotionsWithoutEqualsSign() {
        var parsed = RepertoirePgn.parse("""
                [Event "One"]
                1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 *

                [Event "Two"]
                [FEN "8/P7/8/8/8/8/k7/7K w - - 0 1"]
                1. a8Q *
                """);

        assertThat(parsed.games()).hasSize(2);
        assertThat(parsed.illegalLines()).isZero();
        assertThat(only(parsed.games().get(1)).uci()).isEqualTo("a7a8q");
    }

    @Test
    void leavesOutOtherVariantsAndUnreadableStartsAndCleansComments() {
        var parsed = RepertoirePgn.parse("""
                [Variant "Chess960"]
                1. e4 *

                [FEN "not a fen"]
                1. e4 *

                [Event "Three"]
                1. e4 {Plan [%csl Ge4] \u0007ok} *
                """);

        assertThat(parsed.games()).hasSize(1);
        assertThat(RepertoirePgn.noteText(only(parsed.games().getFirst()).child().comment)).isEqualTo("Plan ok");
        assertThat(RepertoirePgn.noteText(" [%cal Ga1a2] ")).isNull();
        assertThat(RepertoirePgn.noteText("x".repeat(5000))).hasSize(4000);
    }

    @Test
    void boundsDeepSideLines() {
        var text = new StringBuilder("1. e4 e5 ");
        for (int i = 0; i < 100; i++) {
            text.append("(1... c5 ");
        }
        text.append(")".repeat(100)).append(" 2. Nf3 *");

        var parsed = RepertoirePgn.parse(text.toString());

        var e4 = only(parsed.games().getFirst()).child();
        assertThat(sans(e4)).containsExactly("e5", "c5");
        assertThat(sans(e4.children.get(0).child())).containsExactly("Nf3");
    }

    private static RepertoirePgn.Edge only(RepertoirePgn.Node node) {
        assertThat(node.children).hasSize(1);
        return node.children.getFirst();
    }

    private static List<String> sans(RepertoirePgn.Node node) {
        return node.children.stream().map(RepertoirePgn.Edge::san).toList();
    }
}
