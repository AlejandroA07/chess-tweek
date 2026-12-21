package com.chesstweek.practice.web;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;

import com.fasterxml.jackson.annotation.JsonValue;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.practice.api.ThinkingGuideLines;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The Thinking Guide's kept lines (docs/specs/thinking-guide.md, Part 2): the lines kept from
 * each card, keeping one, and removing one. Writes are same-origin only, and every request is
 * validated before the session is checked.
 */
@RestController
public final class ThinkingGuideController {

    private static final String UCI = "[a-h][1-8][a-h][1-8][qrbn]?";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final ThinkingGuideLines lines;

    ThinkingGuideController(LichessSessionAuthorizer sessionAuthorizer, ThinkingGuideLines lines) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.lines = lines;
    }

    /** How many lines the account keeps from each card. */
    @GetMapping("/api/training/thinking-guide/counts")
    public ResponseEntity<?> counts(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> {
            Map<String, Integer> counts = new LinkedHashMap<>();
            lines.counts(accountId).forEach((card, count) -> counts.put(card.key(), count));
            return TrainingRequests.ok(new CountsResponse(counts));
        });
    }

    /** The lines kept from one card, newest first. */
    @GetMapping("/api/training/thinking-guide/lines")
    public ResponseEntity<?> lines(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestParam(name = "card", defaultValue = "") String card) {
        Optional<ThinkingGuideLines.Card> parsed = ThinkingGuideLines.Card.fromKey(card);
        if (parsed.isEmpty()) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new LinesResponse(lines.lines(accountId, parsed.get()).stream().map(LineBody::from).toList())));
    }

    /**
     * Keeps a line finished in {@code card}: Opening Readiness with the owner's {@code side}, any
     * other card continuing the kept line {@code from}. {@code moves} are the card's own UCI moves.
     */
    @PostMapping("/api/training/thinking-guide/lines")
    public ResponseEntity<?> keep(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) KeepRequest body) {
        Optional<ThinkingGuideLines.Card> card = body == null ? Optional.empty()
                : ThinkingGuideLines.Card.fromKey(body.card());
        Optional<ThinkingGuideLines.Side> side = body == null ? Optional.empty() : side(body.side());
        boolean first = card.isPresent() && card.get().previous().isEmpty();
        boolean valid = card.isPresent()
                && (first ? side.isPresent() && body.from() == null : body.from() != null && body.from() > 0)
                && body.moves() != null
                && !body.moves().isEmpty()
                && body.moves().size() <= ExplorerLine.MAX_MOVES
                && body.moves().stream().allMatch(move -> move != null && move.matches(UCI));
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId ->
                switch (lines.keep(accountId, card.get(), side.orElse(null), body.from(), body.moves())) {
                    case ThinkingGuideLines.Kept kept -> TrainingRequests.created(LineBody.from(kept.line()));
                    case ThinkingGuideLines.FromNotFound ignored ->
                            TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDE_LINE_NOT_FOUND);
                    case ThinkingGuideLines.NotEnded ignored ->
                            TrainingRequests.error(HttpStatus.UNPROCESSABLE_CONTENT, TrainingErrorCodes.GUIDE_LINE_NOT_ENDED);
                    case ThinkingGuideLines.TooMany ignored ->
                            TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_GUIDE_LINES);
                });
    }

    @DeleteMapping("/api/training/thinking-guide/lines/{id}")
    public ResponseEntity<?> remove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        boolean valid = id.matches("[1-9][0-9]{0,14}");
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId ->
                lines.remove(accountId, Long.parseLong(id))
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDE_LINE_NOT_FOUND));
    }

    private static Optional<ThinkingGuideLines.Side> side(String value) {
        if ("white".equals(value)) {
            return Optional.of(ThinkingGuideLines.Side.WHITE);
        }
        if ("black".equals(value)) {
            return Optional.of(ThinkingGuideLines.Side.BLACK);
        }
        return Optional.empty();
    }

    public record KeepRequest(String card, String side, Long from, List<String> moves) {}

    public record MoveBody(String uci, String san, String fen) {}

    public record LineBody(
            long id,
            KeptCard card,
            GameJson.PlayerColor side,
            List<MoveBody> moves,
            int cardStartPly,
            String fen,
            Instant keptAt) {

        static LineBody from(ThinkingGuideLines.KeptLine line) {
            return new LineBody(
                    line.id(),
                    KeptCard.from(line.card()),
                    color(line.side()),
                    line.moves().stream().map(move -> new MoveBody(move.uci(), move.san(), move.position().fen())).toList(),
                    line.cardStartPly(),
                    line.end().fen(),
                    line.keptAt());
        }
    }

    public record LinesResponse(List<LineBody> lines) {}

    public record CountsResponse(Map<String, Integer> counts) {}

    /** A card lines are kept from, written as its key. */
    public enum KeptCard {
        OPENING_READINESS,
        ACTIVE_MIDDLEGAME,
        CALCULATION_AND_PLANS;

        /** The value for ThinkingGuideLines.Card; the compiler requires a case for each of its values. */
        static KeptCard from(ThinkingGuideLines.Card value) {
            return switch (value) {
                case OPENING_READINESS -> OPENING_READINESS;
                case ACTIVE_MIDDLEGAME -> ACTIVE_MIDDLEGAME;
                case CALCULATION_AND_PLANS -> CALCULATION_AND_PLANS;
            };
        }

        @JsonValue
        String json() {
            return switch (this) {
                case OPENING_READINESS -> ThinkingGuideLines.Card.OPENING_READINESS.key();
                case ACTIVE_MIDDLEGAME -> ThinkingGuideLines.Card.ACTIVE_MIDDLEGAME.key();
                case CALCULATION_AND_PLANS -> ThinkingGuideLines.Card.CALCULATION_AND_PLANS.key();
            };
        }
    }

    /** The colour for ThinkingGuideLines.Side; the compiler requires a case for each of its values. */
    private static GameJson.PlayerColor color(ThinkingGuideLines.Side value) {
        return switch (value) {
            case WHITE -> GameJson.PlayerColor.WHITE;
            case BLACK -> GameJson.PlayerColor.BLACK;
        };
    }
}
