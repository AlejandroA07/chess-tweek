package com.chesstweek.accounts.web;

import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicInteger;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.shared.database.DatabaseBackups;
import com.chesstweek.shared.database.TestBackups;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BackupControllerTest {

    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String ORIGIN = "http://127.0.0.1:8080";

    @TempDir
    Path directory;

    private DatabaseBackups backups;
    private final AtomicInteger authorizations = new AtomicInteger();

    @BeforeEach
    void setUp() throws Exception {
        backups = TestBackups.in(directory);
    }

    @Test
    void listsMakesAndRestoresBackupsForTheOwner() throws Exception {
        MockMvc mvc = mvc(sealed -> LichessSessionAuthorization.local("profile1"));

        mvc.perform(get("/api/backups").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.backups").isEmpty())
                .andExpect(jsonPath("$.kept").value(3))
                .andExpect(jsonPath("$.pendingRestore").doesNotExist())
                .andExpect(jsonPath("$.lastRestore").doesNotExist());

        mvc.perform(post("/api/backups").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.backups.length()").value(1))
                .andExpect(jsonPath("$.backups[0].beforeRestore").value(false))
                .andExpect(jsonPath("$.backups[0].bytes").isNumber());
        String name = backups.list().getFirst().name();

        mvc.perform(put("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"backup\":\"" + name + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingRestore").value(name));

        mvc.perform(delete("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingRestore").doesNotExist());
        assertThat(backups.pendingRestore()).isEmpty();
    }

    @Test
    void aRestoreNamesOnlyAListedBackup() throws Exception {
        MockMvc mvc = mvc(sealed -> LichessSessionAuthorization.local("profile1"));

        for (String body : new String[] {
                "{\"backup\":\"../chess-tweek.db\"}", "{\"backup\":\"/etc/passwd\"}",
                "{\"backup\":\"chess-tweek-20990101T000000000Z.db\"}"}) {
            mvc.perform(put("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("backup_not_found"));
        }
        for (String body : new String[] {"{}", "{\"backup\":\"" + "a".repeat(81) + "\"}"}) {
            mvc.perform(put("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertThat(backups.pendingRestore()).isEmpty();
    }

    @Test
    void refusesChangesFromAnotherOriginBeforeAuthorizing() throws Exception {
        MockMvc mvc = mvc(sealed -> {
            authorizations.incrementAndGet();
            return LichessSessionAuthorization.local("profile1");
        });

        mvc.perform(post("/api/backups").cookie(SESSION).header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/backups").cookie(SESSION))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/backups/restore").cookie(SESSION).header("Origin", "https://example.com")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"backup\":\"x\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/backups/restore").cookie(SESSION).header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());

        assertThat(authorizations).hasValue(0);
        assertThat(backups.list()).isEmpty();
    }

    @Test
    void refusesARequestWithoutTheOwnersSession() throws Exception {
        MockMvc mvc = mvc(sealed -> LichessSessionAuthorization.disconnected(false));

        mvc.perform(get("/api/backups").cookie(SESSION))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"));
        mvc.perform(post("/api/backups").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());
        mvc.perform(put("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"backup\":\"x\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/backups/restore").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());

        assertThat(backups.list()).isEmpty();
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new BackupController(authorizer, backups)).build();
    }
}
