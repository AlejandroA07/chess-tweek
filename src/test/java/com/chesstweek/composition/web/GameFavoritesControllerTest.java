package com.chesstweek.composition.web;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameShortlists;
import com.chesstweek.gamereview.internal.persistence.GameCatalogStore;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Starring and unstarring games over the real database. */
class GameFavoritesControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");

    @TempDir
    Path directory;

    @Test
    void starsListsAndUnstarsTheOwnersGames() throws Exception {
        try (var application = start()) {
            store(application, "owner-id", "game0001");
            MockMvc owner = mvc(application, sealed -> connected("owner-id"));

            owner.perform(get("/api/games/favorites").cookie(SESSION))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.games").isEmpty());
            owner.perform(write(put("/api/games/lichess/game0001/favorite"))).andExpect(status().isNoContent());
            owner.perform(write(put("/api/games/lichess/game0001/favorite"))).andExpect(status().isNoContent());
            owner.perform(get("/api/games/favorites").cookie(SESSION))
                    .andExpect(jsonPath("$.games[0].source").value("lichess"))
                    .andExpect(jsonPath("$.games[0].id").value("game0001"))
                    .andExpect(jsonPath("$.games.length()").value(1));
            owner.perform(write(delete("/api/games/lichess/game0001/favorite"))).andExpect(status().isNoContent());
            owner.perform(write(delete("/api/games/lichess/game0001/favorite"))).andExpect(status().isNoContent());
            owner.perform(get("/api/games/favorites").cookie(SESSION)).andExpect(jsonPath("$.games").isEmpty());
        }
    }

    @Test
    void refusesAnotherAccountsGameAMalformedOneAndUnauthorizedRequests() throws Exception {
        try (var application = start()) {
            store(application, "owner-id", "game0001");
            MockMvc other = mvc(application, sealed -> connected("other-id"));
            other.perform(write(put("/api/games/lichess/game0001/favorite")))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error").value("game_not_found"));
            other.perform(write(delete("/api/games/lichess/game0001/favorite"))).andExpect(status().isNoContent());

            MockMvc owner = mvc(application, sealed -> connected("owner-id"));
            for (String path : List.of("/api/games/elsewhere/game0001/favorite", "/api/games/lichess/no!/favorite",
                    "/api/games/chesscom/abc/favorite")) {
                owner.perform(write(put(path)))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.error").value("invalid_training_request"));
            }
            owner.perform(put("/api/games/lichess/game0001/favorite").cookie(SESSION)
                    .header("Origin", "https://evil.example")).andExpect(status().isForbidden());

            MockMvc disconnected = mvc(application, sealed -> LichessSessionAuthorization.disconnected(false));
            disconnected.perform(get("/api/games/favorites")).andExpect(status().isUnauthorized());
            disconnected.perform(write(put("/api/games/lichess/game0001/favorite"))).andExpect(status().isUnauthorized());
            owner.perform(get("/api/games/favorites").cookie(SESSION)).andExpect(jsonPath("$.games").isEmpty());
        }
    }

    private static MockMvc mvc(ConfigurableApplicationContext application, LichessSessionAuthorizer authorizer) {
        return MockMvcBuilders.standaloneSetup(new GameFavoritesController(
                authorizer, application.getBean(GameShortlists.class))).build();
    }

    private static MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request) {
        return request.cookie(SESSION).header("Origin", ORIGIN);
    }

    private static LichessSessionAuthorization connected(String account) {
        return LichessSessionAuthorization.connected(account, "ChessOwner", "liu_private_token_123");
    }

    private static void store(ConfigurableApplicationContext application, String account, String id) {
        application.getBean(GameCatalogStore.class).save(account, List.of(new CatalogGame(
                GameRef.lichess(id),
                Instant.parse("2026-11-13T10:00:00Z"),
                Instant.parse("2026-11-13T10:05:00Z"),
                CatalogGame.Status.RESIGN,
                CatalogGame.Result.WIN,
                CatalogGame.Color.WHITE,
                1500,
                null,
                new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                CatalogGame.Speed.BLITZ,
                true,
                CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(300, 0, null),
                null,
                null,
                "e4 e5",
                null,
                List.of(),
                true)), Instant.parse("2026-12-01T12:00:00Z"));
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
