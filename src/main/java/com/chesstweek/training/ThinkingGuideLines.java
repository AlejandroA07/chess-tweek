package com.chesstweek.training;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * The Thinking Guide's kept lines (docs/planning/15-thinking-guide.md, Part 2). A line the owner
 * finished in one card and kept is where the next card starts. Each line is the whole game from the
 * starting position, so the next card continues it; the service plays every move to check it is
 * legal and checks that the line ended by its card's rule. Stockfish's verdicts are not stored.
 */
public interface ThinkingGuideLines {

    /** The most lines one account keeps from one card. */
    int MAX_LINES_PER_CARD = 200;
    /** The most owner moves Opening Readiness allows; the line ends on castling. */
    int OPENING_READINESS_MOVES = 10;
    /** The owner moves of Active Middlegame Play. */
    int ACTIVE_MIDDLEGAME_MOVES = 5;
    /** The owner moves of Calculation, Attack and Defense, and Plans. */
    int CALCULATION_AND_PLANS_MOVES = 10;
    // Conversion and Endgame, the last card, is played out on the page and keeps no lines.

    /** The cards a line can be kept from, by their page keys. The last card keeps no lines. */
    enum Card {
        OPENING_READINESS("opening-readiness"),
        ACTIVE_MIDDLEGAME("active-middlegame"),
        CALCULATION_AND_PLANS("calculation-and-plans");

        private final String key;

        Card(String key) {
            this.key = key;
        }

        public String key() {
            return key;
        }

        /** The card whose kept lines this card continues, or empty for Opening Readiness. */
        public Optional<Card> previous() {
            return ordinal() == 0 ? Optional.empty() : Optional.of(values()[ordinal() - 1]);
        }

        public static Optional<Card> fromKey(String key) {
            for (Card card : values()) {
                if (card.key.equals(key)) {
                    return Optional.of(card);
                }
            }
            return Optional.empty();
        }
    }

    enum Side {
        WHITE,
        BLACK
    }

    /**
     * Keeps a line finished in {@code card}. Opening Readiness starts at the starting position with
     * the owner on {@code side}; every other card continues the account's kept line {@code fromId}
     * of the card before, whose side it keeps ({@code side} is then ignored). {@code moves} are the
     * UCI moves played in this card. Keeping the same line again returns the line already kept.
     */
    KeepResult keep(String accountId, Card card, Side side, Long fromId, List<String> moves);

    /** The account's lines kept from {@code card}, newest first. */
    List<KeptLine> lines(String accountId, Card card);

    /** How many lines the account keeps from each card. */
    Map<Card, Integer> counts(String accountId);

    /** Removes one of the account's kept lines; false when it has no such line. */
    boolean remove(String accountId, long id);

    /** A kept line: every move from the starting position, of which the card's own start at {@code cardStartPly}. */
    record KeptLine(long id, Card card, Side side, List<Move> moves, int cardStartPly, ExplorerPosition end, Instant keptAt) {

        public KeptLine {
            Objects.requireNonNull(card);
            Objects.requireNonNull(side);
            moves = List.copyOf(moves);
            Objects.requireNonNull(end);
            Objects.requireNonNull(keptAt);
            if (cardStartPly < 0 || cardStartPly >= moves.size()) {
                throw new IllegalArgumentException("A card's moves are part of its line");
            }
        }
    }

    /** One move of a kept line and the position after it, so a later card can tell a repetition. */
    record Move(String uci, String san, ExplorerPosition position) {

        public Move {
            Objects.requireNonNull(uci);
            Objects.requireNonNull(san);
            Objects.requireNonNull(position);
        }
    }

    sealed interface KeepResult {}

    record Kept(KeptLine line) implements KeepResult {}

    /** {@code fromId} is not one of the account's lines kept from the card before. */
    record FromNotFound() implements KeepResult {}

    /** A move is not legal, or the line did not end by the card's rule. */
    record NotEnded() implements KeepResult {}

    /** The account already keeps {@value #MAX_LINES_PER_CARD} lines from this card. */
    record TooMany() implements KeepResult {}
}
