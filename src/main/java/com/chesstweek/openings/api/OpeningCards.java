package com.chesstweek.openings.api;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * My Openings (docs/specs/my-openings.md): the openings the owner added, in the order they were
 * added, each with the variations saved on it. There are none until the owner adds one.
 */
public interface OpeningCards {

    int MAX_CARDS = 100;
    /** The most variations on one card. */
    int MAX_VARIATIONS = 100;
    int MAX_NAME_LENGTH = 300;
    Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{1,120}");

    List<Card> cards(String accountId);

    /** Replaces all the account's cards. */
    void save(String accountId, List<Card> cards);

    /** Whether the cards can be saved: within the limits, with valid keys and names, each key once. */
    static boolean valid(List<Card> cards) {
        if (cards == null || cards.size() > MAX_CARDS) {
            return false;
        }
        Set<String> openings = new HashSet<>();
        for (Card card : cards) {
            if (card == null || !valid(card.key(), card.name()) || !openings.add(card.key())
                    || card.variations() == null || card.variations().size() > MAX_VARIATIONS) {
                return false;
            }
            Set<String> variations = new HashSet<>();
            for (Variation variation : card.variations()) {
                if (variation == null || !valid(variation.key(), variation.name()) || !variations.add(variation.key())) {
                    return false;
                }
            }
        }
        return true;
    }

    private static boolean valid(String key, String name) {
        return key != null && KEY.matcher(key).matches()
                && name != null && !name.isBlank() && name.length() <= MAX_NAME_LENGTH
                && name.codePoints().noneMatch(Character::isISOControl);
    }

    /** An opening, by its Lichess opening category. */
    record Card(String key, String name, List<Variation> variations) {}

    /** A variation on a card; it can belong to another opening. */
    record Variation(String key, String name) {}
}
