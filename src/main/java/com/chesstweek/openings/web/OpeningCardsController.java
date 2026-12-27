package com.chesstweek.openings.web;

import java.util.List;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.shared.chess.OpeningTagLines;
import com.chesstweek.web.TrainingRequests;

/**
 * My Openings (docs/specs/my-openings.md): reads and replaces the owner's opening cards. A save is
 * same-origin only and validates every card before the session check. Each card comes back with its
 * opening's moves, which the page links to the Explorer, a study of the opening, and a repertoire.
 */
@RestController
public final class OpeningCardsController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningCards openingCards;

    OpeningCardsController(LichessSessionAuthorizer sessionAuthorizer, OpeningCards openingCards) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.openingCards = openingCards;
    }

    @GetMapping("/api/openings/cards")
    public ResponseEntity<?> cards(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession,
                accountId -> TrainingRequests.ok(response(openingCards.cards(accountId))));
    }

    @PutMapping("/api/openings/cards")
    public ResponseEntity<?> save(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) SaveCardsRequest body) {
        boolean valid = body != null && OpeningCards.valid(body.cards());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> {
            openingCards.save(accountId, body.cards());
            return TrainingRequests.ok(response(openingCards.cards(accountId)));
        });
    }

    private static OpeningCardsResponse response(List<OpeningCards.Card> cards) {
        return new OpeningCardsResponse(cards.stream()
                .map(card -> new OpeningCardBody(card.key(), card.name(), line(card.key()), card.variations().stream()
                        .map(variation -> new CardVariationBody(variation.key(), variation.name(), line(variation.key())))
                        .toList(), card.studies(), card.repertoires()))
                .toList());
    }

    private static List<String> line(String key) {
        return OpeningTagLines.bundled().line(key).map(OpeningTable.Line::moves).orElse(List.of());
    }

    public record SaveCardsRequest(List<OpeningCards.Card> cards) {}

    /** {@code line} is the opening's moves from the start, in UCI; empty when the opening table has none. */
    public record CardVariationBody(String key, String name, List<String> line) {}

    /** {@code studies} and {@code repertoires} are the ids of those the owner connected. */
    public record OpeningCardBody(
            String key, String name, List<String> line, List<CardVariationBody> variations, List<String> studies,
            List<Long> repertoires) {}

    public record OpeningCardsResponse(List<OpeningCardBody> cards) {}
}
