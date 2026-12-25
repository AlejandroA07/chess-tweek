package com.chesstweek.games.api;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * The owner's answers to the review questions at their own moves, with one-tap causes
 * (docs/specs/game-test-mode.md, decisions 7 and 10). They are kept with the game and the move and
 * go when the game is deleted.
 */
public interface MoveNotes {

    /** The most characters one answer holds. */
    int MAX_ANSWER = 2_000;
    /** The longest game that is reviewed. */
    int MAX_PLY = 1_200;

    /** The game's notes in move order; empty when the account has no such game. */
    Optional<List<Note>> notes(String accountId, GameRef game);

    /** Stores a move's note in place of its last one; a note without any answer or cause is removed. */
    SaveOutcome save(String accountId, GameRef game, Note note);

    /** Whether text can be an answer: bounded, with no control characters except line breaks and tabs. */
    static boolean validAnswer(String answer) {
        return answer != null
                && answer.length() <= MAX_ANSWER
                && answer.chars().noneMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\r' && c != '\t');
    }

    enum SaveOutcome {
        SAVED,
        GAME_NOT_FOUND,
        /** The game has no such move, or it is the opponent's. */
        NOT_OWNER_MOVE
    }

    /** Why a mistake happened, as the owner sees it. */
    enum Cause {
        MISSED_TACTIC,
        MISCALCULATED,
        MISSED_THREAT,
        TIME_PRESSURE,
        WRONG_PLAN;

        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        public static Optional<Cause> fromValue(String value) {
            return Arrays.stream(values()).filter(cause -> cause.value().equals(value)).findFirst();
        }
    }

    /** An unanswered question is an empty text; causes are listed once each, in their own order. */
    record Note(
            int ply, String whyPlayed, String whyBad, String whyBetter, String takeaway, List<Cause> causes) {

        public Note {
            if (ply < 1 || ply > MAX_PLY || !validAnswer(whyPlayed) || !validAnswer(whyBad)
                    || !validAnswer(whyBetter) || !validAnswer(takeaway)) {
                throw new IllegalArgumentException("Move note is invalid");
            }
            whyPlayed = whyPlayed.strip();
            whyBad = whyBad.strip();
            whyBetter = whyBetter.strip();
            takeaway = takeaway.strip();
            causes = causes.isEmpty() ? List.of() : List.copyOf(EnumSet.copyOf(causes));
        }

        public boolean isEmpty() {
            return whyPlayed.isEmpty() && whyBad.isEmpty() && whyBetter.isEmpty() && takeaway.isEmpty()
                    && causes.isEmpty();
        }
    }
}
