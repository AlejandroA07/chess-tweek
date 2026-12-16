package com.chesstweek.accounts.application;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.api.Profiles;

import static org.assertj.core.api.Assertions.assertThat;

class ProfilePersistenceTest {

    @Test
    void aCopyHasNoProfileUntilTheFirstStartCreatesOneAndKeepsItAcrossRestarts(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        Profile created;
        try (var application = start(database)) {
            Profiles profiles = application.getBean(Profiles.class);
            assertThat(profiles.current()).isEmpty();

            created = ((Profiles.Created) profiles.create("  Manuel ")).profile();

            assertThat(created.displayName()).isEqualTo("Manuel");
            assertThat(created.id()).matches("profile-[A-Za-z0-9_-]{22}");
        }
        try (var application = start(database)) {
            assertThat(application.getBean(Profiles.class).current()).contains(created);
        }
    }

    @Test
    void aSecondProfileIsNeverCreated(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            Profiles profiles = application.getBean(Profiles.class);
            Profile first = ((Profiles.Created) profiles.create("Manuel")).profile();

            Profiles.Creation second = profiles.create("Someone else");

            assertThat(second).isEqualTo(new Profiles.AlreadyExists(first));
            assertThat(profiles.current()).contains(first);
        }
    }

    @Test
    void twoCopiesGetDifferentProfileIds(@TempDir Path directory) {
        String one;
        String other;
        try (var application = start(directory.resolve("one/chess-tweek.db"))) {
            one = ((Profiles.Created) application.getBean(Profiles.class).create("A")).profile().id();
        }
        try (var application = start(directory.resolve("other/chess-tweek.db"))) {
            other = ((Profiles.Created) application.getBean(Profiles.class).create("A")).profile().id();
        }
        assertThat(one).isNotEqualTo(other);
    }

    @Test
    void aRenameAndAChosenLichessAccountAreKeptAcrossRestarts(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            Profiles profiles = application.getBean(Profiles.class);
            profiles.create("Player");
            assertThat(profiles.lichessAccount()).isEmpty();

            assertThat(profiles.rename("  Alejandro ")).map(Profile::displayName).contains("Alejandro");
            profiles.useLichessAccount("alestream");
        }
        try (var application = start(database)) {
            Profiles profiles = application.getBean(Profiles.class);
            assertThat(profiles.current()).map(Profile::displayName).contains("Alejandro");
            assertThat(profiles.lichessAccount()).contains("alestream");
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
