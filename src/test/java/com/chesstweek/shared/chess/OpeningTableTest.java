package com.chesstweek.shared.chess;

import java.io.Reader;
import java.io.StringReader;
import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpeningTableTest {

    private static final String HEADER = "eco\tname\tpgn\n";

    @Test
    void loadsTheWholeBundledTable() {
        OpeningTable table = OpeningTable.bundled();

        // 3,865 named lines in the pinned upstream commit, every one a distinct position.
        assertThat(table.size()).isEqualTo(3_865);
        assertThat(table.deepestPly()).isBetween(30, 40);
    }

    @Test
    void namesTheOwnersOpenings() {
        OpeningTable table = OpeningTable.bundled();

        assertThat(table.at(after("d2d4", "d7d5", "c1f4")))
                .contains(new OpeningTable.Opening("D00", "Queen's Pawn Game: Accelerated London System"));
        assertThat(table.at(after("d2d4", "g8f6", "g1f3", "g7g6", "c1f4")))
                .contains(new OpeningTable.Opening("A48", "London System"));
        assertThat(table.at(after("e2e4", "c7c6")))
                .contains(new OpeningTable.Opening("B10", "Caro-Kann Defense"));
        assertThat(table.at(after("e2e4", "c7c6", "d2d4", "d7d5", "e4e5")))
                .contains(new OpeningTable.Opening("B12", "Caro-Kann Defense: Advance Variation"));
    }

    @Test
    void findsANameThroughATransposition() {
        OpeningTable table = OpeningTable.bundled();

        // The table names 1. d4 d5 2. c4 e6; reaching it as 1. c4 e6 2. d4 d5 gives the same name.
        var direct = table.at(after("d2d4", "d7d5", "c2c4", "e7e6"));
        var transposed = table.at(after("c2c4", "e7e6", "d2d4", "d7d5"));

        assertThat(direct).isPresent();
        assertThat(transposed).isEqualTo(direct);
    }

    @Test
    void hasNoNameForTheStartOrAnUnnamedPosition() {
        OpeningTable table = OpeningTable.bundled();

        assertThat(table.at(after())).isEmpty();
        assertThat(table.at(after("h2h4", "a7a5", "h4h5", "a5a4", "h5h6", "a4a3", "h6g7", "a3b2"))).isEmpty();
    }

    @Test
    void readsTheLichessFormat() {
        OpeningTable table = OpeningTable.read(List.of(
                reader(HEADER + "B10\tCaro-Kann Defense\t1. e4 c6\n"),
                reader(HEADER + "A00\tAmar Opening: Paris Gambit\t1. Nh3 d5 2. g3 e5 3. f4\n\n")));

        assertThat(table.size()).isEqualTo(2);
        assertThat(table.deepestPly()).isEqualTo(5);
        assertThat(table.at(after("g1h3", "d7d5", "g2g3", "e7e5", "f2f4")))
                .contains(new OpeningTable.Opening("A00", "Amar Opening: Paris Gambit"));
        // Every named line keeps its moves in UCI, in file order.
        assertThat(table.lines()).containsExactly(
                new OpeningTable.Line(new OpeningTable.Opening("B10", "Caro-Kann Defense"), List.of("e2e4", "c7c6")),
                new OpeningTable.Line(new OpeningTable.Opening("A00", "Amar Opening: Paris Gambit"),
                        List.of("g1h3", "d7d5", "g2g3", "e7e5", "f2f4")));
        assertThat(OpeningTable.bundled().lines()).hasSize(3_865);
    }

    @Test
    void rejectsAMalformedTable() {
        assertRejected("eco\tname\n" + "B10\tCaro-Kann Defense\t1. e4 c6\n");
        assertRejected(HEADER + "B1\tCaro-Kann Defense\t1. e4 c6\n");
        assertRejected(HEADER + "B10\tCaro-Kann Defense\n");
        assertRejected(HEADER + "B10\t\t1. e4 c6\n");
        assertRejected(HEADER + "B10\tCaro-Kann\u0007 Defense\t1. e4 c6\n");
        assertRejected(HEADER + "B10\tCaro-Kann Defense\t1. e4 c5 2. Ke3 Kd6\n");
        assertRejected(HEADER + "B10\tCaro-Kann Defense\t1. e4 c6 2. Nf6\n");
        assertRejected(HEADER + "B10\tCaro-Kann Defense\t1.\n");
        assertRejected(HEADER + "B10\tCaro-Kann Defense\t1. e4 c6\n" + "B10\tCaro-Kann again\t1. e4 c6\n");
        assertRejected(HEADER);
    }

    private static void assertRejected(String text) {
        assertThatThrownBy(() -> OpeningTable.read(List.of(reader(text))))
                .isInstanceOf(IllegalStateException.class);
    }

    private static Reader reader(String text) {
        return new StringReader(text);
    }

    private static ExplorerPosition after(String... moves) {
        ExplorerPosition start = ExplorerPosition.parse(
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();
        return ExplorerLine.play(start, List.of(moves)).orElseThrow().end();
    }
}
