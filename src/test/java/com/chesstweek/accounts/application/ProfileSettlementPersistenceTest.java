package com.chesstweek.accounts.application;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.accounts.api.Profiles;
import com.chesstweek.identity.LichessSessionAuthorization.Type;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

/** The owner's copy: data stored under their Lichess account before the profile existed. */
class ProfileSettlementPersistenceTest {

    /** The position after 1.a3, where no starter note is written. */
    private static final ExplorerPosition AFTER_A3 = ExplorerPosition.parse(
            "rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1").orElseThrow();

    @Test
    void theProfileAdoptsTheAccountTheDataIsUnderAndKeepsItAcrossRestarts(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            application.getBean(OpeningNotes.class).save("lichess-owner", AFTER_A3, "A quiet start.");
            assertThat(application.getBean(AccountDataStore.class).rowsByAccount()).containsOnlyKeys("lichess-owner");
            application.getBean(Profiles.class).create("Owner");

            // No Lichess session at all: the request is still for the owner's data.
            var answer = application.getBean(LichessSessionAuthorizer.class).authorize(null);

            assertThat(answer.type()).isEqualTo(Type.LOCAL);
            assertThat(answer.accountId()).isEqualTo("lichess-owner");
        }
        try (var application = start(database)) {
            assertThat(application.getBean(ProfileStore.class).settledId()).contains("lichess-owner");
            var answer = application.getBean(LichessSessionAuthorizer.class).authorize(null);
            assertThat(answer.accountId()).isEqualTo("lichess-owner");
            assertThat(application.getBean(OpeningNotes.class).note(answer.accountId(), AFTER_A3))
                    .map(OpeningNotes.Note::text).contains("A quiet start.");
        }
    }

    @Test
    void aNewCopyKeepsItsOwnIdAndWorksWithoutLichess(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            String own = ((Profiles.Created) application.getBean(Profiles.class).create("Friend")).profile().id();

            var answer = application.getBean(LichessSessionAuthorizer.class).authorize(null);

            assertThat(answer.type()).isEqualTo(Type.LOCAL);
            assertThat(answer.accountId()).isEqualTo(own);
            assertThat(application.getBean(LichessSessionAuthorizer.class).authorizeConnected(null).type())
                    .isEqualTo(Type.DISCONNECTED);
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
