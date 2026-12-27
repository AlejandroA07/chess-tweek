package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Opening notes for the explorer: the owner's own notes, one per position.
 * Writes are same-origin only and validate the position and text before the session check.
 */
@RestController
public final class OpeningNotesController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningNotes openingNotes;

    OpeningNotesController(LichessSessionAuthorizer sessionAuthorizer, OpeningNotes openingNotes) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.openingNotes = openingNotes;
    }

    @GetMapping("/api/explorer/notes")
    public ResponseEntity<?> note(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestParam(name = "fen", defaultValue = "") String fen) {
        Optional<ExplorerPosition> position = ExplorerPosition.parse(fen);
        if (position.isEmpty()) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new NoteResponse(openingNotes.note(accountId, position.get()).map(note -> new NoteBody(note.text(), note.updatedAt())).orElse(null))));
    }

    @PutMapping("/api/explorer/notes")
    public ResponseEntity<?> save(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) SaveRequest body) {
        Optional<ExplorerPosition> position = body == null
                ? Optional.empty()
                : ExplorerPosition.parse(body.fen());
        boolean valid = position.isPresent() && OpeningNotes.validText(body.text());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> {
            openingNotes.save(accountId, position.get(), body.text());
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        });
    }

    @DeleteMapping("/api/explorer/notes")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestParam(name = "fen", defaultValue = "") String fen) {
        Optional<ExplorerPosition> position = ExplorerPosition.parse(fen);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, position.isPresent(), accountId -> {
            openingNotes.delete(accountId, position.get());
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        });
    }

    public record SaveRequest(String fen, String text) {}

    public record NoteBody(String text, Instant updatedAt) {}

    public record NoteResponse(@Nullable NoteBody note) {}
}
