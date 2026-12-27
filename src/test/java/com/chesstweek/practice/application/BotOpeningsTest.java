package com.chesstweek.practice.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.api.BotGames.Opening;
import com.chesstweek.practice.api.BotGames.Side;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

/** What the bot can open with, and from which side (docs/specs/bot-games.md, decisions 10 to 13). */
class BotOpeningsTest {

    private static final ExplorerPosition START = ExplorerPosition.parse(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();

    @Test
    void theBotPlaysTheSideThatMakesTheOpeningsLastMove() {
        assertThat(BotOpenings.side("London System")).contains(Side.WHITE);
        assertThat(BotOpenings.side("Caro-Kann Defense")).contains(Side.BLACK);
        assertThat(BotOpenings.side("Sicilian Defense")).contains(Side.BLACK);
        assertThat(BotOpenings.side("Sicilian Defense: Najdorf Variation")).contains(Side.BLACK);
        assertThat(BotOpenings.side("No Such Opening")).isEmpty();
    }

    @Test
    void aWholeOpeningCoversItsVariationsAndOneVariationOnlyItsOwn() {
        BotOpenings openings = new BotOpenings(null);
        ExplorerPosition advance = after("e2e4", "c7c6", "d2d4", "d7d5", "e4e5");

        BotOpenings.Book whole = openings.book("owner-id", new Opening(null, "Caro-Kann Defense")).orElseThrow();
        assertThat(whole.at(after("e2e4"))).containsExactly("c7c6");
        // Several variations continue here, and the bot picks one of their moves.
        assertThat(whole.at(advance)).hasSizeGreaterThan(1);

        BotOpenings.Book classical = openings.book(
                "owner-id", new Opening(null, "Caro-Kann Defense: Classical Variation")).orElseThrow();
        assertThat(classical.botSide()).isEqualTo(Side.BLACK);
        assertThat(classical.at(advance)).isEmpty();
        assertThat(classical.at(after("e2e4"))).containsExactly("c7c6");
        // The owner's own moves are never in the book.
        assertThat(classical.at(START)).isEmpty();
    }

    @Test
    void aTranspositionIntoTheLineIsStillInIt() {
        BotOpenings.Book book = new BotOpenings(null)
                .book("owner-id", new Opening(null, "Caro-Kann Defense")).orElseThrow();
        // 1. d4 c6 2. e4 reaches the position after 1. e4 c6 2. d4.
        assertThat(book.at(after("d2d4", "c7c6", "e2e4")))
                .isEqualTo(book.at(after("e2e4", "c7c6", "d2d4")))
                .contains("d7d5");
    }

    @Test
    void aRepertoireIsPlayedFromItsOwnSideThroughItsStartMoves() {
        ExplorerPosition start = after("d2d4", "d7d5");
        ExplorerPosition bf4 = after("d2d4", "d7d5", "c1f4");
        var detail = new Repertoires.Detail(
                new Repertoires.Summary(7, "London", "", "", Repertoires.Color.WHITE, List.of("d4", "d5"), 2, 1000, Instant.EPOCH),
                start.fen(), List.of("d2d4", "d7d5"), List.of(
                        new Repertoires.Move(start.fen(), "c1f4", "Bf4", bf4.fen(), true),
                        new Repertoires.Move(bf4.fen(), "g8f6", "Nf6", after("d2d4", "d7d5", "c1f4", "g8f6").fen(), false)));
        BotOpenings openings = new BotOpenings(repertoires(detail));

        BotOpenings.Book book = openings.book("owner-id", new Opening(7L, null)).orElseThrow();
        assertThat(book.botSide()).isEqualTo(Side.WHITE);
        assertThat(book.at(START)).containsExactly("d2d4");
        assertThat(book.at(start)).containsExactly("c1f4");
        assertThat(book.at(bf4)).isEmpty();
        assertThat(openings.book("owner-id", new Opening(8L, null))).isEmpty();
        assertThat(openings.book("other-id", new Opening(7L, null))).isEmpty();
    }

    @Test
    void theOpeningListIsSearchedByEveryWordWithoutAccents() {
        assertThat(BotOpenings.search("london")).extracting(BotGames.NamedOpening::name)
                .startsWith("London System")
                .contains("Queen's Pawn Game: Accelerated London System")
                .hasSizeLessThanOrEqualTo(BotOpenings.MAX_RESULTS);
        assertThat(BotOpenings.search("CARO advance")).isNotEmpty()
                .allMatch(opening -> opening.name().startsWith("Caro-Kann Defense: Advance"));
        assertThat(BotOpenings.search("reti opening")).extracting(BotGames.NamedOpening::name)
                .contains("Réti Opening");
        assertThat(BotOpenings.search("zzzz")).isEmpty();
    }

    private static ExplorerPosition after(String... moves) {
        return ExplorerLine.play(START, List.of(moves)).orElseThrow().end();
    }

    /** One repertoire of owner-id's; everything else is unused here. */
    private static Repertoires repertoires(Repertoires.Detail detail) {
        return (Repertoires) java.lang.reflect.Proxy.newProxyInstance(
                BotOpeningsTest.class.getClassLoader(), new Class<?>[] {Repertoires.class},
                (proxy, method, arguments) -> {
                    assertThat(method.getName()).isEqualTo("detail");
                    return "owner-id".equals(arguments[0]) && Long.valueOf(7).equals(arguments[1])
                            ? Optional.of(detail) : Optional.empty();
                });
    }
}
