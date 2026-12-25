package com.chesstweek.games.web;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.MoveNotes;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The owner's review notes at the moves of one stored game (docs/specs/game-test-mode.md,
 * decisions 7 and 10), scoped to the authorized account; saving is a same-origin write.
 */
@RestController
public final class MoveNotesController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final MoveNotes notes;

    MoveNotesController(LichessSessionAuthorizer sessionAuthorizer, MoveNotes notes) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.notes = notes;
    }

    @GetMapping("/api/games/{source}/{gameId}/notes")
    public ResponseEntity<?> notes(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        if (game.isEmpty()) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                notes.notes(accountId, game.get())
                        .<ResponseEntity<?>>map(stored -> TrainingRequests.ok(new MoveNotesResponse(
                                stored.stream().map(MoveNotesController::note).toList())))
                        .orElseGet(MoveNotesController::gameNotFound));
    }

    @PutMapping("/api/games/{source}/{gameId}/notes/{ply}")
    public ResponseEntity<?> save(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId,
            @PathVariable("ply") int ply,
            @RequestBody(required = false) MoveNoteRequest body) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        Optional<MoveNotes.Note> note = note(ply, body);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                game.isPresent() && note.isPresent(), accountId ->
                        switch (notes.save(accountId, game.get(), note.get())) {
                            case SAVED -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
                            case GAME_NOT_FOUND -> gameNotFound();
                            case NOT_OWNER_MOVE -> TrainingRequests.error(
                                    HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
                        });
    }

    /** The note a request holds, or empty when any part of it is missing or out of bounds. */
    private static Optional<MoveNotes.Note> note(int ply, MoveNoteRequest body) {
        if (body == null || body.causes() == null || body.causes().size() > MoveNotes.Cause.values().length
                || ply < 1 || ply > MoveNotes.MAX_PLY
                || !MoveNotes.validAnswer(body.whyPlayed()) || !MoveNotes.validAnswer(body.whyBad())
                || !MoveNotes.validAnswer(body.whyBetter()) || !MoveNotes.validAnswer(body.takeaway())) {
            return Optional.empty();
        }
        List<MoveNotes.Cause> causes = body.causes().stream()
                .flatMap(cause -> MoveNotes.Cause.fromValue(cause).stream())
                .toList();
        return causes.size() != body.causes().size()
                ? Optional.empty()
                : Optional.of(new MoveNotes.Note(
                        ply, body.whyPlayed(), body.whyBad(), body.whyBetter(), body.takeaway(), causes));
    }

    private static ResponseEntity<?> gameNotFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND);
    }

    private static MoveNoteResponse note(MoveNotes.Note note) {
        return new MoveNoteResponse(note.ply(), note.whyPlayed(), note.whyBad(), note.whyBetter(), note.takeaway(),
                note.causes().stream().map(MoveCause::from).toList());
    }

    public record MoveNoteRequest(
            String whyPlayed, String whyBad, String whyBetter, String takeaway, List<String> causes) {}

    /** An unanswered question is an empty text. */
    public record MoveNoteResponse(
            int ply, String whyPlayed, String whyBad, String whyBetter, String takeaway, List<MoveCause> causes) {}

    public record MoveNotesResponse(List<MoveNoteResponse> notes) {}

    /** Why a mistake happened, written in lower case. */
    public enum MoveCause {
        MISSED_TACTIC,
        MISCALCULATED,
        MISSED_THREAT,
        TIME_PRESSURE,
        WRONG_PLAN;

        /** The value for MoveNotes.Cause; the compiler requires a case for each of its values. */
        static MoveCause from(MoveNotes.Cause value) {
            return switch (value) {
                case MISSED_TACTIC -> MISSED_TACTIC;
                case MISCALCULATED -> MISCALCULATED;
                case MISSED_THREAT -> MISSED_THREAT;
                case TIME_PRESSURE -> TIME_PRESSURE;
                case WRONG_PLAN -> WRONG_PLAN;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
