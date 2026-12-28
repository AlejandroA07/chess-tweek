package com.chesstweek.training;

import java.nio.file.Path;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.notation.NotationType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpeningNotesPersistenceTest {

    @Test
    void startsWithoutNotesAndKeepsTheOwnersOwn(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        ExplorerPosition london = after("d4 d5 Bf4");
        ExplorerPosition sicilian = after("e4 c5");
        try (var application = start(database)) {
            var notes = application.getBean(OpeningNotes.class);
            assertThat(notes.note("owner", london)).isEmpty();

            notes.save("owner", london, "My plan: Ne5 and f4.");
            notes.save("owner", sicilian, "Line one\nLine two");
            assertThat(notes.note("someone-else", london)).isEmpty();
            assertThat(notes.notes("someone-else")).isEmpty();
            assertThat(notes.notes("owner")).extracting(own -> own.position().fen())
                    .containsExactlyInAnyOrder(london.fen(), sicilian.fen());

            assertThatThrownBy(() -> notes.save("owner", sicilian, "x".repeat(4001)))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> notes.save("owner", sicilian, "bell\u0007"))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        try (var restarted = start(database)) {
            var notes = restarted.getBean(OpeningNotes.class);
            assertThat(notes.note("owner", london).orElseThrow().text()).isEqualTo("My plan: Ne5 and f4.");
            assertThat(notes.note("owner", sicilian).orElseThrow().text()).isEqualTo("Line one\nLine two");

            // The last changed note comes first.
            notes.save("owner", london, "Changed.");
            assertThat(notes.notes("owner")).extracting(own -> own.note().text())
                    .containsExactly("Changed.", "Line one\nLine two");

            notes.save("owner", london, "  ");
            notes.delete("owner", sicilian);
            assertThat(notes.note("owner", london)).isEmpty();
            assertThat(notes.note("owner", sicilian)).isEmpty();
        }
    }

    private static ExplorerPosition after(String moves) {
        var game = new ChessGame();
        game.playMoves(NotationType.SAN, moves);
        return ExplorerPosition.of(game);
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
