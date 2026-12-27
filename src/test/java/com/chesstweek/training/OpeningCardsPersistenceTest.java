package com.chesstweek.training;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.StudyStore;
import com.chesstweek.openings.api.OpeningCards.Card;
import com.chesstweek.openings.api.OpeningCards.Variation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpeningCardsPersistenceTest {

    private static final Card SICILIAN = new Card("Sicilian_Defense", "Sicilian Defense", Color.BLACK, List.of(), List.of(), List.of());
    /** The variations keep their order, and the second one belongs to another opening. */
    private static final Card ITALIAN = new Card("Italian_Game", "Italian Game", Color.BLACK, List.of(
            new Variation("Italian_Game_Two_Knights_Defense", "Italian Game Two Knights Defense"),
            new Variation("Four_Knights_Game_Italian_Variation", "Four Knights Game Italian Variation")), List.of(), List.of());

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

    @Test
    void connectsOnlyTheAccountsOwnStudiesAndRepertoires(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            var cards = application.getBean(OpeningCards.class);
            var repertoires = application.getBean(Repertoires.class);
            var studies = application.getBean(StudyStore.class);
            long own = repertoire(repertoires, "owner");
            long other = repertoire(repertoires, "someone-else");
            save(studies, "owner", "AbCd1234");
            save(studies, "owner", "EfGh5678");
            save(studies, "someone-else", "XyXy0000");

            cards.save("owner", List.of(SICILIAN, new Card("Italian_Game", "Italian Game", Color.BLACK, List.of(),
                    List.of("EfGh5678", "XyXy0000", "AbCd1234"), List.of(other, own, 999L))));
            Card connected = cards.cards("owner").getLast();
            assertThat(connected.studies()).containsExactly("EfGh5678", "AbCd1234");
            assertThat(connected.repertoires()).containsExactly(own);

            // A refresh writes the study again and keeps the connection; removing the study ends it.
            save(studies, "owner", "EfGh5678");
            assertThat(cards.cards("owner").getLast().studies()).containsExactly("EfGh5678", "AbCd1234");
            studies.delete("owner", "EfGh5678");
            repertoires.delete("owner", own);
            assertThat(cards.cards("owner").getLast().studies()).containsExactly("AbCd1234");
            assertThat(cards.cards("owner").getLast().repertoires()).isEmpty();

            // Removing a card leaves the study itself.
            cards.save("owner", List.of(SICILIAN));
            assertThat(studies.study("owner", "AbCd1234")).isPresent();
        }
    }

    private static long repertoire(Repertoires repertoires, String account) {
        return repertoires.create(account, new Repertoires.Title("Italian Game", "", ""), Repertoires.Color.WHITE,
                List.of(), List.of("e2e4")).summary().id();
    }

    private static void save(StudyStore studies, String account, String id) {
        Instant now = Instant.parse("2026-12-27T10:00:00Z");
        studies.replace(account, new StudyStore.StoredStudy(id, "Study " + id, null, 1, 0, 0, now, now),
                List.of(new StudyStore.StoredChapter(0, "Chapter", "https://lichess.org/study/" + id + "/AbCdEfGh",
                        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", null, "[]", List.of(), List.of())));
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
