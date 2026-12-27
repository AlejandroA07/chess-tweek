package com.chesstweek.openings.web;

import java.util.List;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.web.TrainingRequests;

/**
 * My Openings (docs/specs/my-openings.md): reads and replaces the owner's opening cards. A save is
 * same-origin only and validates every card before the session check.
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
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new OpeningCardsResponse(openingCards.cards(accountId).stream()
                        .map(card -> new OpeningCardBody(card.key(), card.name(), card.variations().stream()
                                .map(variation -> new CardVariationBody(variation.key(), variation.name()))
                                .toList()))
                        .toList())));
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
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        });
    }

    public record SaveCardsRequest(List<OpeningCards.Card> cards) {}

    public record CardVariationBody(String key, String name) {}

    public record OpeningCardBody(String key, String name, List<CardVariationBody> variations) {}

    public record OpeningCardsResponse(List<OpeningCardBody> cards) {}
}
