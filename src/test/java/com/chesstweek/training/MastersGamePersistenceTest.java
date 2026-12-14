package com.chesstweek.training;

import java.nio.file.Path;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.training.internal.persistence.MastersGameStore;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MastersGamePersistenceTest {

    @Test
    void keepsSavedGamesAcrossARestartWithinTheLimit(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            var games = application.getBean(MastersGameStore.class);

            games.put("game0001", "{\"v\":1}", Instant.ofEpochMilli(1_000), 2);
            games.put("game0002", "{\"v\":2}", Instant.ofEpochMilli(2_000), 2);
            games.put("game0003", "{\"v\":3}", Instant.ofEpochMilli(3_000), 2);

            assertThat(games.find("game0001")).isEmpty();
            assertThat(games.find("game0002")).contains("{\"v\":2}");
            assertThatThrownBy(() -> games.find("../x")).isInstanceOf(IllegalArgumentException.class);
        }
        try (var restarted = start(database)) {
            assertThat(restarted.getBean(MastersGameStore.class).find("game0003")).contains("{\"v\":3}");
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
