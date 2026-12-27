package com.chesstweek.training;

import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.OpeningCards.Card;
import com.chesstweek.openings.api.OpeningCards.Variation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpeningCardsPersistenceTest {

    private static final Card SICILIAN = new Card("Sicilian_Defense", "Sicilian Defense", List.of());
    /** The variations keep their order, and the second one belongs to another opening. */
    private static final Card ITALIAN = new Card("Italian_Game", "Italian Game", List.of(
            new Variation("Italian_Game_Two_Knights_Defense", "Italian Game Two Knights Defense"),
            new Variation("Four_Knights_Game_Italian_Variation", "Four Knights Game Italian Variation")));

    @Test
    void startsEmptyAndKeepsEachAccountsCardsInOrder(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            var cards = application.getBean(OpeningCards.class);
            assertThat(cards.cards("owner")).isEmpty();

            cards.save("owner", List.of(SICILIAN, ITALIAN));
            cards.save("someone-else", List.of(ITALIAN));
        }
        try (var restarted = start(database)) {
            var cards = restarted.getBean(OpeningCards.class);
            assertThat(cards.cards("owner")).containsExactly(SICILIAN, ITALIAN);

            cards.save("owner", List.of(SICILIAN));
            assertThat(cards.cards("owner")).containsExactly(SICILIAN);
            assertThatThrownBy(() -> cards.save("owner", List.of(ITALIAN, ITALIAN)))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(cards.cards("owner")).containsExactly(SICILIAN);
            cards.save("owner", List.of());
            assertThat(cards.cards("owner")).isEmpty();
            assertThat(cards.cards("someone-else")).containsExactly(ITALIAN);
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
