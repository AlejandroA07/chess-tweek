package com.chesstweek.games.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.MoveNotes;
import com.chesstweek.games.application.GameCatalogStore;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Review notes over the real database. */
class MoveNotesControllerTest {

    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final String NOTES = "/api/games/lichess/game0001/notes";
    private static final Instant PLAYED = Instant.parse("2026-11-13T10:00:00Z");

    @TempDir
    Path directory;

    @Test
    void savesReplacesAndRemovesTheNoteOfAnOwnMove() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> connected("owner-id"));

            owner.perform(save(3, "I wanted the bishop.\\nThen stop.", "[\"wrong_plan\",\"missed_tactic\"]"))
                    .andExpect(status().isNoContent())
                    .andExpect(header().string("Cache-Control", "no-store"));
            owner.perform(save(1, " first ", "[]")).andExpect(status().isNoContent());
            owner.perform(get(NOTES).cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.notes.length()").value(2))
                    .andExpect(jsonPath("$.notes[0].ply").value(1))
                    .andExpect(jsonPath("$.notes[0].whyPlayed").value("first"))
                    .andExpect(jsonPath("$.notes[1].whyPlayed").value("I wanted the bishop.\nThen stop."))
                    .andExpect(jsonPath("$.notes[1].takeaway").value(""))
                    .andExpect(jsonPath("$.notes[1].causes[0]").value("missed_tactic"))
                    .andExpect(jsonPath("$.notes[1].causes[1]").value("wrong_plan"));

            owner.perform(save(3, "", "[\"time_pressure\"]")).andExpect(status().isNoContent());
            owner.perform(save(1, "  ", "[]")).andExpect(status().isNoContent());
            owner.perform(get(NOTES).cookie(SESSION))
                    .andExpect(jsonPath("$.notes.length()").value(1))
                    .andExpect(jsonPath("$.notes[0].causes.length()").value(1))
                    .andExpect(jsonPath("$.notes[0].causes[0]").value("time_pressure"));

            // Deleting the game takes its notes and causes with it.
            application.getBean(GameDeletion.class).delete("owner-id", GameRef.lichess("game0001"));
            assertThat(count(application, "game_review_move_note")).isZero();
            assertThat(count(application, "game_review_move_cause")).isZero();
        }
    }

    @Test
    void refusesInvalidNotesOpponentMovesAndDeniedRequests() throws Exception {
        try (var application = start()) {
            MockMvc owner = mvc(application, sealed -> connected("owner-id"));
            for (int ply : new int[] {0, 2, 5, 1_201}) {
                owner.perform(save(ply, "why", "[]")).andExpect(status().isBadRequest());
            }
            owner.perform(save(1, "x".repeat(2_001), "[]")).andExpect(status().isBadRequest());
            owner.perform(save(1, "bell\\u0007", "[]")).andExpect(status().isBadRequest());
            owner.perform(save(1, "why", "[\"unlucky\"]")).andExpect(status().isBadRequest());
            owner.perform(save(1, "why", "[null]")).andExpect(status().isBadRequest());
            owner.perform(save(1, "why", "null")).andExpect(status().isBadRequest());
            owner.perform(write(put(NOTES + "/1"))).andExpect(status().isBadRequest());
            owner.perform(write(put("/api/games/elsewhere/game0001/notes/1")).content(body("why", "[]")))
                    .andExpect(status().isBadRequest());
            owner.perform(get("/api/games/elsewhere/game0001/notes").cookie(SESSION)).andExpect(status().isBadRequest());

            owner.perform(put(NOTES + "/1").cookie(SESSION).contentType(MediaType.APPLICATION_JSON)
                    .content(body("why", "[]"))).andExpect(status().isForbidden());
            owner.perform(save(1, "why", "[]").header("Sec-Fetch-Site", "cross-site"))
                    .andExpect(status().isForbidden());
            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            disconnected.perform(save(1, "why", "[]")).andExpect(status().isUnauthorized());
            disconnected.perform(get(NOTES)).andExpect(status().isUnauthorized());

            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(save(1, "why", "[]")).andExpect(status().isNotFound());
            other.perform(get(NOTES).cookie(SESSION)).andExpect(status().isNotFound());
            assertThat(count(application, "game_review_move_note")).isZero();
        }
    }

    private static int count(ConfigurableApplicationContext application, String table) {
        return application.getBean(JdbcTemplate.class).queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
    }

    private static MockHttpServletRequestBuilder save(int ply, String whyPlayed, String causes) {
        return write(put(NOTES + "/" + ply)).content(body(whyPlayed, causes));
    }

    private static String body(String whyPlayed, String causes) {
        return "{\"whyPlayed\":\"" + whyPlayed + "\",\"whyBad\":\"\",\"whyBetter\":\"\",\"takeaway\":\"\",\"causes\":"
                + causes + "}";
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request) {
        return request.cookie(SESSION).header("Origin", "http://127.0.0.1:8080").contentType(MediaType.APPLICATION_JSON);
    }

    private static MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(
                new MoveNotesController(authorizer, application.getBean(MoveNotes.class))).build();
    }

    private static LichessSessionAuthorization connected(String account) {
        return LichessSessionAuthorization.connected(account, "ChessOwner", "liu_private_token_123");
    }

    /** White's game of four plies. */
    private ConfigurableApplicationContext start() {
        var application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
        application.getBean(GameCatalogStore.class).save("owner-id", List.of(new CatalogGame(
                GameRef.lichess("game0001"), PLAYED, PLAYED.plusSeconds(300), CatalogGame.Status.RESIGN,
                CatalogGame.Result.WIN, CatalogGame.Color.WHITE, 1500, null,
                new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                CatalogGame.Speed.BLITZ, true, CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(300, 0, null), null, null, "e4 e5 Nf3 Nc6", null, List.of(), true)),
                PLAYED);
        return application;
    }
}
