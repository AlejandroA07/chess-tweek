package com.chesstweek.games.infrastructure;

import com.chesstweek.games.api.SavedPlaythroughs;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SavedPlaythroughsPersistenceTest {

    private static final String START = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";

    @Test
    void savesListsOpensReplacesAndDeletesPerAccount(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long id;
        try (var application = start(database)) {
            var playthroughs = application.getBean(SavedPlaythroughs.class);
            id = playthroughs.save("owner", draft("London System", 3, "[1]")).orElseThrow();
            long second = playthroughs.save("owner", draft(null, 1, "[2]")).orElseThrow();

            assertThat(playthroughs.list("owner")).extracting(SavedPlaythroughs.Summary::id).containsExactly(second, id);
            assertThat(playthroughs.list("someone-else")).isEmpty();
            assertThat(playthroughs.find("someone-else", id)).isEmpty();
            assertThat(playthroughs.delete("someone-else", id)).isFalse();
            assertThat(playthroughs.replace("someone-else", id, draft("Theirs", 1, "[9]"))).isFalse();

            SavedPlaythroughs.Saved saved = playthroughs.find("owner", id).orElseThrow();
            assertThat(saved.summary().title()).isEqualTo("London System");
            assertThat(saved.summary().ownerSide()).isEqualTo("black");
            assertThat(saved.summary().plies()).isEqualTo(3);
            assertThat(saved.summary().mistakes()).isEqualTo(1);
            assertThat(saved.movesJson()).isEqualTo("[1]");
        }
        try (var restarted = start(database)) {
            var playthroughs = restarted.getBean(SavedPlaythroughs.class);
            assertThat(playthroughs.replace("owner", id, draft("London System", 5, "[3]"))).isTrue();
            assertThat(playthroughs.find("owner", id).orElseThrow().movesJson()).isEqualTo("[3]");
            assertThat(playthroughs.list("owner").getFirst().id()).isEqualTo(id);

            assertThat(playthroughs.delete("owner", id)).isTrue();
            assertThat(playthroughs.find("owner", id)).isEmpty();
            assertThat(playthroughs.list("owner")).hasSize(1);
        }
    }

    @Test
    void keepsAtMostTheLimitPerAccountAndRejectsABadAccount(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            var playthroughs = application.getBean(SavedPlaythroughs.class);
            var jdbc = application.getBean(JdbcTemplate.class);
            for (int index = 0; index < SavedPlaythroughs.MAX_PER_ACCOUNT; index++) {
                jdbc.update("""
                        INSERT INTO game_saved_playthrough
                            (account_id, title, start_fen, owner_side, plies, inaccuracies, mistakes, blunders,
                             moves_json, saved_at_ms)
                        VALUES ('owner', NULL, ?, 'black', 1, 0, 0, 0, '[]', ?)
                        """, START, index);
            }

            assertThat(playthroughs.save("owner", draft(null, 1, "[]"))).isEmpty();
            assertThat(playthroughs.save("other", draft(null, 1, "[]"))).isPresent();
            assertThatThrownBy(() -> playthroughs.list("bad account")).isInstanceOf(IllegalArgumentException.class);
        }
    }

    private static SavedPlaythroughs.Draft draft(String title, int plies, String moves) {
        return new SavedPlaythroughs.Draft(title, START, "black", plies, 0, 1, 0, moves);
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
