package com.chesstweek.accounts.infrastructure;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.accounts.api.StockfishChoice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class StockfishChoicePersistenceTest {

    @Test
    void keepsTheChosenFileAcrossRestartsUntilItIsCleared(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        Path file = Path.of("/Users/owner/engines/stockfish");
        try (var application = start(database)) {
            StockfishChoice choice = application.getBean(StockfishChoice.class);
            assertThat(choice.chosen()).isEmpty();

            choice.choose(Path.of("/opt/first/stockfish"));
            choice.choose(file);

            assertThat(choice.chosen()).contains(file);
        }
        try (var application = start(database)) {
            StockfishChoice choice = application.getBean(StockfishChoice.class);
            assertThat(choice.chosen()).contains(file);

            choice.clear();

            assertThat(choice.chosen()).isEmpty();
        }
        try (var application = start(database)) {
            assertThat(application.getBean(StockfishChoice.class).chosen()).isEmpty();
        }
    }

    @Test
    void refusesAPathThatIsNotAbsoluteAndNormalized(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            StockfishChoice choice = application.getBean(StockfishChoice.class);

            for (Path path : new Path[] {Path.of("stockfish"), Path.of("/opt/../stockfish"), Path.of("/")}) {
                assertThatIllegalArgumentException().isThrownBy(() -> choice.choose(path));
            }
            assertThatIllegalArgumentException().isThrownBy(() -> choice.choose(null));
            assertThat(choice.chosen()).isEmpty();
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
