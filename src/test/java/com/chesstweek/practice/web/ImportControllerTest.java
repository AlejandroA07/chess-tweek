package com.chesstweek.practice.web;

import java.nio.file.Path;
import java.util.List;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.practice.api.Imports;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The Imported page's endpoints over the real rules and database. */
class ImportControllerTest {

    private static final String BASE = "/api/imports";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String TEXT = "[White \\\"A\\\"]\\n[Black \\\"B\\\"]\\n\\n1. e4 e5 *\\n\\n"
            + "[FEN \\\"6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1\\\"]\\n\\n1. Rd8# *\\n\\n[Variant \\\"Atomic\\\"]\\n1. e4 *";
    private static final String CREATE = "{\"title\":\"My book\",\"text\":\"" + TEXT + "\"}";

    @TempDir
    Path directory;

    @Test
    void previewsStoresPlaysAndDeletesAnImport() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            Imports imports = application.getBean(Imports.class);

            owner.perform(write(post(BASE + "/preview"), "{\"text\":\"" + TEXT + "\"}"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.games").value(1))
                    .andExpect(jsonPath("$.positions").value(1))
                    .andExpect(jsonPath("$.withSolution").value(1))
                    .andExpect(jsonPath("$.skippedCount").value(1))
                    .andExpect(jsonPath("$.skipped[0].reason").value("other_variant"));
            assertThat(imports.list("owner-id")).isEmpty();

            owner.perform(write(post(BASE), CREATE)).andExpect(status().isCreated());
            long id = imports.list("owner-id").getFirst().id();
            owner.perform(get(BASE).cookie(SESSION))
                    .andExpect(jsonPath("$.imports[0].title").value("My book"))
                    .andExpect(jsonPath("$.imports[0].done").value(0));
            owner.perform(get(BASE + "/" + id).cookie(SESSION))
                    .andExpect(jsonPath("$.games[0].white").value("A"))
                    .andExpect(jsonPath("$.positions[0].solverMoves").value(1))
                    .andExpect(jsonPath("$.positions[0].solution").doesNotExist());
            String gameId = imports.detail("owner-id", id).orElseThrow().games().getFirst().gameId();
            owner.perform(get(BASE + "/games/" + gameId).cookie(SESSION))
                    .andExpect(jsonPath("$.importId").value(id))
                    .andExpect(jsonPath("$.game.black").value("B"));

            String position = BASE + "/" + id + "/positions/1";
            owner.perform(write(post(position + "/moves/0"), "{\"move\":\"d1d2\"}"))
                    .andExpect(jsonPath("$.outcome").value("wrong"));
            owner.perform(write(post(position + "/moves/0"), "{\"move\":\"d1a5\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("illegal_training_move"));
            owner.perform(write(post(position + "/moves/0"), "{\"move\":\"d1d8\"}"))
                    .andExpect(jsonPath("$.outcome").value("solved"));
            owner.perform(write(post(position + "/solution"), null)).andExpect(jsonPath("$.moves[0]").value("d1d8"));
            owner.perform(write(post(position + "/seen"), null)).andExpect(status().isNotFound());
            owner.perform(write(post(BASE + "/" + id + "/restart"), null)).andExpect(status().isNoContent());
            owner.perform(write(delete(BASE + "/" + id), null)).andExpect(status().isNoContent());
            owner.perform(get(BASE + "/" + id).cookie(SESSION))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("import_not_found"));
        }
    }

    @Test
    void misshapenInputIsRefusedBeforeAnythingIsStored() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));
            for (String body : new String[] {null, "{}", "{\"title\":\"T\"}", "{\"title\":\"T\",\"text\":\"  \"}",
                    "{\"title\":\" \",\"text\":\"1. e4\"}", "{\"title\":\"a\\u0000b\",\"text\":\"1. e4\"}",
                    "{\"title\":\"T\",\"text\":\"" + "x".repeat(Imports.MAX_TEXT + 1) + "\"}"}) {
                owner.perform(write(post(BASE), body))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            owner.perform(write(post(BASE), "{\"title\":\"T\",\"text\":\"nothing here\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("import_empty"));
            String many = "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1\\n".repeat(Imports.MAX_ENTRIES + 1);
            for (String path : List.of(BASE, BASE + "/preview")) {
                owner.perform(write(post(path), "{\"title\":\"T\",\"text\":\"" + many + "\"}"))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("import_too_large"));
            }
            owner.perform(write(post(BASE + "/1/positions/1/moves/0"), "{\"move\":\"castle\"}"))
                    .andExpect(status().isBadRequest());
            owner.perform(get(BASE + "/games/..%2F1").cookie(SESSION)).andExpect(status().is4xxClientError());
            assertThat(application.getBean(Imports.class).list("owner-id")).isEmpty();
        }
    }

    @Test
    void everyEndpointRefusesAStrangerAndEveryWriteAnotherOrigin() throws Exception {
        try (var application = start()) {
            Imports imports = application.getBean(Imports.class);
            imports.create("owner-id", "Private", "1. e4 e5 *");
            long id = imports.list("owner-id").getFirst().id();
            MockMvc stranger = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            MockMvc owner = mvc(application, sealed -> LichessSessionAuthorization.local("owner-id"));

            for (String path : List.of(BASE, BASE + "/" + id, BASE + "/games/a1b2c3d4e5f6g7h8")) {
                stranger.perform(get(path).cookie(SESSION))
                        .andExpect(status().isUnauthorized())
                        .andExpect(jsonPath("$.error").value("not_connected"));
            }
            List<String[]> writes = List.of(
                    new String[] {BASE, CREATE},
                    new String[] {BASE + "/preview", "{\"text\":\"1. e4\"}"},
                    new String[] {BASE + "/" + id + "/restart", null},
                    new String[] {BASE + "/" + id + "/positions/1/moves/0", "{\"move\":\"e2e4\"}"},
                    new String[] {BASE + "/" + id + "/positions/1/solution", null},
                    new String[] {BASE + "/" + id + "/positions/1/seen", null});
            for (String[] request : writes) {
                stranger.perform(write(post(request[0]), request[1])).andExpect(status().isUnauthorized());
                var foreign = post(request[0]).cookie(SESSION).header("Origin", "https://example.com");
                owner.perform(request[1] == null ? foreign
                                : foreign.contentType(MediaType.APPLICATION_JSON).content(request[1]))
                        .andExpect(status().isForbidden());
            }
            stranger.perform(write(delete(BASE + "/" + id), null)).andExpect(status().isUnauthorized());
            owner.perform(delete(BASE + "/" + id).cookie(SESSION).header("Origin", "https://example.com"))
                    .andExpect(status().isForbidden());
            assertThat(imports.list("owner-id")).hasSize(1);
        }
    }

    private static MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(
                new ImportController(authorizer, application.getBean(Imports.class))).build();
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request, String body) {
        request.cookie(SESSION).header("Origin", ORIGIN);
        return body == null ? request : request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
