package com.chesstweek.openings.api;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.shared.chess.OpeningTagLines;

/**
 * My Openings (docs/specs/my-openings.md): the openings the owner added, in the order they were
 * added, each with the variations saved on it and the studies and repertoires the owner connected to
 * it. There are none until the owner adds one.
 */
public interface OpeningCards {

    int MAX_CARDS = 100;
    /** The most variations on one card. */
    int MAX_VARIATIONS = 100;
    int MAX_NAME_LENGTH = 300;
    /** The most studies, and the most repertoires, on one card; as many as an account can have. */
    int MAX_CONNECTIONS = 100;
    Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{1,120}");

    List<Card> cards(String accountId);

    /**
     * The side that makes the opening's last move, for an opening whose side the owner has not chosen:
     * White in the London System, Black in the Sicilian Defense. White when no line is known.
     */
    static Color usualSide(String key) {
        return OpeningTagLines.bundled().line(key).map(OpeningTable.Line::moves)
                .filter(moves -> moves.size() % 2 == 0).map(moves -> Color.BLACK).orElse(Color.WHITE);
    }

    /** Replaces all the account's cards. A study or repertoire the account does not have is left out. */
    void save(String accountId, List<Card> cards);

    /** Whether the cards can be saved: within the limits, with valid keys and names, each key once. */
    static boolean valid(List<Card> cards) {
        if (cards == null || cards.size() > MAX_CARDS) {
            return false;
        }
        Set<String> openings = new HashSet<>();
        for (Card card : cards) {
            if (card == null || !valid(card.key(), card.name()) || !openings.add(card.key())
                    || card.variations() == null || card.variations().size() > MAX_VARIATIONS
                    || !distinct(card.studies()) || !distinct(card.repertoires())
                    || !card.studies().stream().allMatch(OpeningStudies::validStudyId)) {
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

    private static boolean distinct(List<?> connections) {
        return connections != null && connections.size() <= MAX_CONNECTIONS
                && connections.stream().allMatch(Objects::nonNull)
                && Set.copyOf(connections).size() == connections.size();
    }

    private static boolean valid(String key, String name) {
        return key != null && KEY.matcher(key).matches()
                && name != null && !name.isBlank() && name.length() <= MAX_NAME_LENGTH
                && name.codePoints().noneMatch(Character::isISOControl);
    }

    /**
     * An opening, by its Lichess opening category, with the connected studies' and repertoires' ids.
     * {@code side} is the side the owner plays; it is null only in a save, for the usual side.
     */
    record Card(
            String key, String name, @Nullable Color side, List<Variation> variations, List<String> studies,
            List<Long> repertoires) {

        /** The owner's side, or the usual one. */
        public Color playedSide() {
            return side == null ? usualSide(key) : side;
        }
    }

    /** A variation on a card; it can belong to another opening. */
    record Variation(String key, String name) {}
}
