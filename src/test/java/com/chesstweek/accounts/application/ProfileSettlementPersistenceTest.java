package com.chesstweek.accounts.application;

import java.nio.file.Path;
import java.util.List;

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
import com.chesstweek.practice.api.ThinkingGuideLines;
import com.chesstweek.practice.api.ThinkingGuideLines.Card;
import com.chesstweek.practice.api.ThinkingGuideLines.Side;

import static org.assertj.core.api.Assertions.assertThat;

/** The owner's copy: data stored under their Lichess account before the profile existed. */
class ProfileSettlementPersistenceTest {

    /** 1.Nf3 Nf6 2.g3 g6 3.Bg2 Bg7 4.O-O: White castles on the owner's fourth move. */
    private static final List<String> WHITE_CASTLES = List.of("g1f3", "g8f6", "g2g3", "g7g6", "f1g2", "f8g7", "e1g1");

    @Test
    void theProfileAdoptsTheAccountTheDataIsUnderAndKeepsItAcrossRestarts(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            application.getBean(ThinkingGuideLines.class)
                    .keep("lichess-owner", Card.OPENING_READINESS, Side.WHITE, null, WHITE_CASTLES);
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
            assertThat(application.getBean(ThinkingGuideLines.class).counts(answer.accountId()))
                    .containsEntry(Card.OPENING_READINESS, 1);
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
