package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.List;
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
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Opening notes for the explorer: the owner's own notes, one per position.
 * Writes are same-origin only and validate the position and text before the session check.
 */
@RestController
public final class OpeningNotesController {

    /** How much of each note the list shows. */
    private static final int EXCERPT_LENGTH = 160;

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

    /** Every note, the last changed first, with the start of its text (docs/specs/explorer.md, "Notes"). */
    @GetMapping("/api/explorer/notes/list")
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new NotesResponse(openingNotes.notes(accountId).stream().map(NoteSummary::from).toList())));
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

    public record NotesResponse(List<NoteSummary> notes) {}

    /** {@code opening} is null when the bundled opening table does not name the position. */
    public record NoteSummary(String fen, @Nullable NoteOpening opening, String excerpt, Instant updatedAt) {

        static NoteSummary from(OpeningNotes.PositionNote own) {
            return new NoteSummary(
                    own.position().fen(),
                    OpeningTable.bundled().at(own.position())
                            .map(opening -> new NoteOpening(opening.eco(), opening.name()))
                            .orElse(null),
                    excerpt(own.note().text()),
                    own.note().updatedAt());
        }

        /** The start of the text on one line, never cut inside a character. */
        private static String excerpt(String text) {
            String line = text.strip().replaceAll("\\s+", " ");
            return line.codePointCount(0, line.length()) <= EXCERPT_LENGTH
                    ? line
                    : line.substring(0, line.offsetByCodePoints(0, EXCERPT_LENGTH)).stripTrailing() + "…";
        }
    }

    public record NoteOpening(String eco, String name) {}
}
