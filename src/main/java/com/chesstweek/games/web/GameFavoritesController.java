package com.chesstweek.games.web;

import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Favorite games (owner request, 2026-12-04): starred in Games or in Guided Game, kept to play
 * from in Guided Game. Every endpoint is scoped to the authorized account; a star is a
 * same-origin write, and only the account's own stored games can be starred.
 */
@RestController
public final class GameFavoritesController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameShortlists shortlists;

    GameFavoritesController(LichessSessionAuthorizer sessionAuthorizer, GameShortlists shortlists) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.shortlists = shortlists;
    }

    /** The favorite games, most recently starred first, as references. */
    @GetMapping("/api/games/favorites")
    public ResponseEntity<?> favorites(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new FavoritesResponse(shortlists.favorites(accountId).stream()
                        .map(CatalogGame::ref)
                        .map(ref -> new GameRefResponse(GameJson.GameSite.of(ref.source().value()), ref.id()))
                        .toList())));
    }

    @PutMapping("/api/games/{source}/{gameId}/favorite")
    public ResponseEntity<?> star(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId ->
                switch (shortlists.star(accountId, game.get())) {
                    case STARRED -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
                    case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND);
                    case FULL -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_FAVORITES);
                });
    }

    @DeleteMapping("/api/games/{source}/{gameId}/favorite")
    public ResponseEntity<?> unstar(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        // Unstarring a game that is not a favorite is already done, so it succeeds as well.
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId -> {
            shortlists.unstar(accountId, game.get());
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        });
    }

    public record GameRefResponse(GameJson.GameSite source, String id) {}

    public record FavoritesResponse(List<GameRefResponse> games) {}
}
