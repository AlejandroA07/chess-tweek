package com.chesstweek.puzzles.api;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;

/**
 * Tactical recognition ({@code docs/specs/tactical-recognition.md}): the Puzzles of one tactic, in short
 * mixed sets. A tactic is a Lichess Theme. Each has up to two choices of its own, such as the piece that
 * pins and what the pin does; a choice left out is mixed.
 *
 * <p>A set is drawn once and remembered for its choice and its {@link Order}: at most {@link #SET_SIZE}
 * Puzzles. Attempts are ordinary Puzzle attempts.
 */
public interface Tactics {

    /** The tactics, named by their Lichess Theme. */
    List<String> TACTICS = List.of(
            "fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "sacrifice", "attraction", "deflection",
            "capturingDefender", "interference", "clearance", "hangingPiece", "trappedPiece", "intermezzo",
            "quietMove", "defensiveMove", "xRayAttack", "collinearMove", "attackingF2F7");

    /** The most Puzzles in a set (owner decision, 2026-12-31). */
    int SET_SIZE = 20;

    /** The fewest Puzzles a choice needs to be played. */
    int MIN_PUZZLES = 10;

    /** How many Puzzles each tactic has for each pair of choices in each band. */
    List<Size> sizes();

    /** The choice's present set, empty before the first one. */
    Optional<SetState> set(String accountId, Choice choice);

    /** Starts an attempt on the next Puzzle of the choice's set, drawing the first set when there is none. */
    Next next(String accountId, Choice choice);

    /** Draws the choice's next set in place of the present one. */
    NewSet newSet(String accountId, Choice choice);

    /**
     * A rating band, lower bound inclusive and upper bound exclusive. The bands follow the feature's
     * rating range ({@link PuzzleLibraryFilter#bands}).
     */
    record Band(int low, int high) {

        private static final Pattern URL_FORM = Pattern.compile("([1-9][0-9]{2,3})-([1-9][0-9]{2,3})");

        /** The stable URL form. */
        public String key() {
            return low + "-" + high;
        }

        /** The band a URL form names; whether the library has it is for the caller to check. */
        public static Optional<Band> fromKey(String text) {
            Matcher match = URL_FORM.matcher(text == null ? "" : text);
            if (!match.matches()) {
                return Optional.empty();
            }
            Band band = new Band(Integer.parseInt(match.group(1)), Integer.parseInt(match.group(2)));
            return band.high() - band.low() == PuzzleLibraryFilter.BAND_WIDTH
                            && band.low() % PuzzleLibraryFilter.RATING_STEP == 0
                    ? Optional.of(band) : Optional.empty();
        }
    }

    /** The order in which a set is played. */
    enum Order {
        /** The easiest first. */
        RATING,
        /** Clear boards first, and at the end crowded ones with more moves to find. */
        PIECES,
        RANDOM;

        /** The stable URL form, also stored. */
        public String key() {
            return name().toLowerCase(Locale.ROOT);
        }

        public static Optional<Order> fromKey(String text) {
            return Arrays.stream(values()).filter(order -> order.key().equals(text)).findFirst();
        }
    }

    /**
     * What the owner practises; a null {@code first} or {@code second} is mixed, and a null {@code band} is
     * every band of the range.
     */
    record Choice(
            String tactic, @Nullable String first, @Nullable String second, @Nullable Band band, Order order) {}

    /** {@code second} is null for a tactic with one choice. */
    record Size(String tactic, String first, @Nullable String second, Band band, int puzzles) {}

    /**
     * A set: its number for this choice, its Puzzles, how many were started, and how many of those were
     * solved without a wrong move or a hint.
     */
    record SetState(int number, int puzzles, int started, int clean) {}

    enum NextOutcome {
        STARTED,
        /** Every Puzzle of the set was started. */
        SET_COMPLETE,
        /** The choice has Puzzles, but all of them are Mastered. */
        ALL_MASTERED,
        NOT_FOUND
    }

    record Next(NextOutcome outcome, PuzzleTraining.@Nullable Attempt attempt, @Nullable SetState set) {}

    enum NewSet { DRAWN, ALL_MASTERED, NOT_FOUND }
}
