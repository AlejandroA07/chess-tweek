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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Deletes, lists and restores the authorized account's games (docs/specs/game-test-mode.md,
 * decision 6). Deleting and restoring are same-origin writes.
 */
@RestController
public final class GameDeletionController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameDeletion deletion;

    GameDeletionController(LichessSessionAuthorizer sessionAuthorizer, GameDeletion deletion) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.deletion = deletion;
    }

    @DeleteMapping("/api/games/{source}/{gameId}")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId ->
                switch (deletion.delete(accountId, game.get())) {
                    case DELETED -> done();
                    case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND);
                    case ANALYSIS_RUNNING ->
                            TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.ANALYSIS_BUSY);
                });
    }

    /** One page of the deleted games, the most recently deleted first. */
    @GetMapping("/api/deleted-games")
    public ResponseEntity<?> deleted(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestParam(name = "offset", defaultValue = "0") int offset,
            @RequestParam(name = "limit", defaultValue = "20") int limit) {
        if (offset < 0 || limit < 1 || limit > GameDeletion.MAX_PAGE) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> {
            GameDeletion.DeletedPage page = deletion.deleted(accountId, offset, limit);
            return TrainingRequests.ok(new DeletedGamesResponse(
                    page.total(), page.games().stream().map(GameDeletionController::game).toList()));
        });
    }

    @PostMapping("/api/deleted-games/{source}/{gameId}/restore")
    public ResponseEntity<?> restore(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId ->
                deletion.restore(accountId, game.get())
                        ? done()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND));
    }

    private static ResponseEntity<?> done() {
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static DeletedGameResponse game(GameDeletion.DeletedGame game) {
        return new DeletedGameResponse(
                GameJson.GameSite.of(game.ref().source().value()),
                game.ref().id(),
                game.playedAt().toString(),
                GameJson.GameOutcome.of(game.result().value()),
                GameJson.PlayerColor.of(game.ownerColor().value()),
                game.opponentName(),
                game.deletedAt().toString());
    }

    public record DeletedGameResponse(
            GameJson.GameSite source,
            String id,
            String playedAt,
            GameJson.GameOutcome result,
            GameJson.PlayerColor ownerColor,
            String opponentName,
            String deletedAt) {}

    public record DeletedGamesResponse(int total, List<DeletedGameResponse> games) {}
}
