package com.chesstweek.accounts.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.api.Profiles;
import com.chesstweek.accounts.domain.DisplayNames;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ProfileControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Profile MANUEL = new Profile(
            "profile-AAAAAAAAAAAAAAAAAAAAAA", "Manuel", Instant.parse("2026-12-16T09:00:00Z"));

    @Test
    void readsNoProfileBeforeTheFirstStart() throws Exception {
        mvc(new FakeProfiles(null)).perform(get("/api/profile"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().json("{\"profile\":null}"));
    }

    @Test
    void readsTheProfileWithoutItsInternalId() throws Exception {
        String body = mvc(new FakeProfiles(MANUEL)).perform(get("/api/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.displayName").value("Manuel"))
                .andExpect(jsonPath("$.profile.createdAt").value("2026-12-16T09:00:00Z"))
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain(MANUEL.id()).doesNotContain("\"id\"");
    }

    @Test
    void createsTheProfileFromTheApp() throws Exception {
        var profiles = new FakeProfiles(null);

        mvc(profiles).perform(post("/api/profile").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\" Manuel \"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.profile.displayName").value("Manuel"));

        assertThat(profiles.created).containsExactly(" Manuel ");
    }

    @Test
    void refusesACreationFromAnotherOriginWithoutCreating() throws Exception {
        var profiles = new FakeProfiles(null);

        mvc(profiles).perform(post("/api/profile").header("Origin", "https://attacker.example")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Manuel\"}"))
                .andExpect(status().isForbidden());
        mvc(profiles).perform(post("/api/profile")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Manuel\"}"))
                .andExpect(status().isForbidden());

        assertThat(profiles.created).isEmpty();
    }

    @Test
    void refusesAnInvalidNameWithoutCreating() throws Exception {
        var profiles = new FakeProfiles(null);

        for (String body : List.of("{\"displayName\":\"\"}", "{\"displayName\":\"a\\nb\"}",
                "{\"displayName\":\"" + "a".repeat(41) + "\"}", "{}", "{\"displayName\":null}")) {
            mvc(profiles).perform(post("/api/profile").header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc(profiles).perform(post("/api/profile").header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());

        assertThat(profiles.created).isEmpty();
    }

    @Test
    void refusesASecondProfile() throws Exception {
        mvc(new FakeProfiles(MANUEL)).perform(post("/api/profile").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Someone\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("profile_exists"));
    }

    @Test
    void reportsAStorageFailureWithoutItsDetail() throws Exception {
        Profiles broken = new FakeProfiles(null) {
            @Override
            public Optional<Profile> current() {
                throw new DataAccessResourceFailureException("database is locked at /secret/path");
            }

            @Override
            public Creation create(String displayName) {
                throw new DataAccessResourceFailureException("database is locked at /secret/path");
            }
        };

        for (var request : List.of(get("/api/profile"), post("/api/profile").header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Manuel\"}"))) {
            String body = mvc(broken).perform(request)
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.error").value("training_unavailable"))
                    .andReturn().getResponse().getContentAsString();
            assertThat(body).doesNotContain("secret");
        }
    }

    @Test
    void renamesTheProfileFromTheApp() throws Exception {
        var profiles = new FakeProfiles(MANUEL);

        mvc(profiles).perform(patch("/api/profile").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\" Alejandro \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.displayName").value("Alejandro"));
    }

    @Test
    void refusesARenameFromAnotherOriginOrWithAnInvalidName() throws Exception {
        var profiles = new FakeProfiles(MANUEL);

        mvc(profiles).perform(patch("/api/profile").header("Origin", "https://attacker.example")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"x\"}"))
                .andExpect(status().isForbidden());
        mvc(profiles).perform(patch("/api/profile").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"a\\nb\"}"))
                .andExpect(status().isBadRequest());
        assertThat(profiles.current()).contains(MANUEL);
    }

    @Test
    void aRenameWithoutAProfileIsNotFound() throws Exception {
        mvc(new FakeProfiles(null)).perform(patch("/api/profile").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Manuel\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("profile_not_found"));
    }

    @Test
    void readsWhichLichessAccountImportsIntoTheProfile() throws Exception {
        var profiles = new FakeProfiles(MANUEL);
        profiles.lichess = "alestream";

        mvc(profiles).perform(get("/api/profile"))
                .andExpect(jsonPath("$.profile.lichessAccount").value("alestream"));
    }

    @Test
    void makesTheConnectedLichessAccountTheProfilesFromLichessNotTheRequest() throws Exception {
        var profiles = new FakeProfiles(MANUEL);
        profiles.lichess = "alestream";
        LichessSessionAuthorizer connectedAsOther =
                sealed -> LichessSessionAuthorization.connected("other-account", "Other", "token");

        mvc(profiles, connectedAsOther).perform(post("/api/profile/lichess-account").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"lichessAccount\":\"someone-else\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.lichessAccount").value("other-account"));

        assertThat(profiles.lichess).isEqualTo("other-account");
    }

    @Test
    void refusesToSwitchTheLichessAccountWithoutLichessOrFromAnotherOrigin() throws Exception {
        var profiles = new FakeProfiles(MANUEL);
        profiles.lichess = "alestream";
        LichessSessionAuthorizer connected = sealed -> LichessSessionAuthorization.connected("other", "Other", "t");

        mvc(profiles, sealed -> LichessSessionAuthorization.disconnected(false))
                .perform(post("/api/profile/lichess-account").header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        mvc(profiles, connected)
                .perform(post("/api/profile/lichess-account").header("Origin", "https://attacker.example"))
                .andExpect(status().isForbidden());
        mvc(profiles, sealed -> LichessSessionAuthorization.unavailable())
                .perform(post("/api/profile/lichess-account").header("Origin", ORIGIN))
                .andExpect(status().isServiceUnavailable());

        assertThat(profiles.lichess).isEqualTo("alestream");
    }

    @Test
    void switchingTheLichessAccountWithoutAProfileIsNotFound() throws Exception {
        LichessSessionAuthorizer connected = sealed -> LichessSessionAuthorization.connected("other", "Other", "t");

        mvc(new FakeProfiles(null), connected)
                .perform(post("/api/profile/lichess-account").header("Origin", ORIGIN))
                .andExpect(status().isNotFound());
    }

    private static MockMvc mvc(Profiles profiles) {
        return mvc(profiles, sealed -> LichessSessionAuthorization.disconnected(false));
    }

    private static MockMvc mvc(Profiles profiles, LichessSessionAuthorizer lichess) {
        return MockMvcBuilders.standaloneSetup(new ProfileController(profiles, lichess)).build();
    }

    private static class FakeProfiles implements Profiles {

        private Profile profile;
        private String lichess;
        private final List<String> created = new ArrayList<>();

        FakeProfiles(Profile profile) {
            this.profile = profile;
        }

        @Override
        public Optional<Profile> current() {
            return Optional.ofNullable(profile);
        }

        @Override
        public Creation create(String displayName) {
            if (profile != null) {
                return new AlreadyExists(profile);
            }
            created.add(displayName);
            profile = new Profile(MANUEL.id(), DisplayNames.normalize(displayName), MANUEL.createdAt());
            return new Created(profile);
        }

        @Override
        public Optional<Profile> rename(String displayName) {
            if (profile == null) {
                return Optional.empty();
            }
            profile = new Profile(profile.id(), DisplayNames.normalize(displayName), profile.createdAt());
            return Optional.of(profile);
        }

        @Override
        public Optional<String> lichessAccount() {
            return Optional.ofNullable(lichess);
        }

        @Override
        public void useLichessAccount(String lichessAccountId) {
            lichess = lichessAccountId;
        }

        @Override
        public boolean isValidName(String displayName) {
            return DisplayNames.isValid(displayName);
        }
    }
}
