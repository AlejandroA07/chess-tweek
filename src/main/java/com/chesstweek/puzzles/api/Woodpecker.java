package com.chesstweek.puzzles.api;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

/**
 * The Woodpecker mode (docs/specs/woodpecker-method.md): a fixed set of Lichess Puzzles, solved again
 * in the same order in up to seven cycles, each in half the days of the one before. It stands alone:
 * its attempts change no Training List, and a set keeps its Puzzles whatever happens to the library.
 */
public interface Woodpecker {

    /** The Puzzles of a Mixed or a Middlegame set. */
    int SET_SIZE = 500;
    int FIRST_CYCLE_DAYS = 28;
    int MAX_CYCLES = 7;

    Overview overview(String accountId);

    /** Picks a new set of a kind and closes the earlier one, which keeps its results. */
    CreateOutcome create(String accountId, Kind kind);

    /**
     * Starts the next cycle. A first cycle whose four weeks are over ends here, and the Puzzles done in
     * it become the set. False when the current cycle is not over or no other one follows.
     */
    boolean startCycle(String accountId, long setId);

    /** Opens the cycle's next Puzzle from its start; one that was left begins again. */
    Opened open(String accountId, long setId);

    Step move(String accountId, long attemptId, String moveUci);

    /** Shows the solution; the Puzzle counts as missed. */
    Step giveUp(String accountId, long attemptId);

    /** Stops or continues the clock; false when the attempt is not open. */
    boolean pause(String accountId, long attemptId, boolean paused);

    /** The results of every theme, or opening, in every cycle of one set; empty when there is no such set. */
    Optional<List<ThemeResult>> themes(String accountId, long setId);

    enum Kind {
        MIXED("mixed"),
        MIDDLEGAME("middlegame"),
        /** The owner's openings only, unbalanced. */
        OPENING("opening");

        private final String key;

        Kind(String key) {
            this.key = key;
        }

        public String key() {
            return key;
        }

        public static Optional<Kind> fromKey(String key) {
            return Arrays.stream(values()).filter(kind -> kind.key.equals(key)).findFirst();
        }
    }

    /** Whether a set can be made now. */
    enum Library {
        READY,
        /** Only the starter pack, or nothing, is stored. */
        DOWNLOADING,
        /** The library is being stored again for a new rating. */
        PREPARING,
        /** The owner keeps other ratings. */
        OTHER_RATINGS
    }

    enum CreateOutcome {
        CREATED,
        LIBRARY_NOT_READY,
        NO_PUZZLES
    }

    enum Status {
        SOLVING,
        /** The first cycle's four weeks are over with Puzzles left. */
        TIME_UP,
        /** A cycle is done and another one follows. */
        RESTING,
        FINISHED,
        /** A newer set replaced it before it was finished. */
        CLOSED
    }

    /** {@code low} and the exclusive {@code high} are the ratings a new set would have. */
    record Overview(int low, int high, Library library, List<KindEntry> kinds) {}

    /** {@code earlier} are the closed sets, newest first. */
    record KindEntry(Kind kind, @Nullable SetEntry current, List<SetEntry> earlier) {}

    /** {@code ratingChanged}: Woodpecker's own rating is another one than when the set was made. */
    record SetEntry(
            long id, int low, int high, int size, Instant createdAt, Status status, boolean ratingChanged,
            List<CycleEntry> cycles) {}

    /** {@code startedAt} is null until the first Puzzle is opened; {@code targetMillis} in the first cycle. */
    record CycleEntry(
            int number, int targetDays, @Nullable Long targetMillis, @Nullable Instant startedAt,
            @Nullable Instant finishedAt, int days, int done, int solved, int points, int maxPoints,
            long elapsedMillis) {}

    record ThemeResult(int cycle, String theme, int done, int solved) {}

    enum OpenOutcome {
        OPENED,
        /** The cycle is over, so there is no Puzzle to open. */
        CYCLE_OVER,
        NOT_FOUND
    }

    record Opened(OpenOutcome outcome, @Nullable Attempt attempt) {}

    /**
     * The position with the owner to move. Nothing says what to look for: no theme, opening, rating or
     * number of moves.
     */
    record Attempt(long attemptId, String positionFen, String setupMove, int cycle, int position, int size) {}

    enum StepOutcome {
        CORRECT,
        SOLVED,
        MISSED,
        ILLEGAL,
        PAUSED,
        NOT_FOUND
    }

    /** {@code result} is there once the Puzzle is over. */
    record Step(StepOutcome outcome, @Nullable String opponentReply, @Nullable Result result) {}

    /** {@code remainingMoves} is the solution from the current position; empty when it was solved. */
    record Result(
            List<String> remainingMoves, int points, int maxPoints, long elapsedMillis, int rating,
            List<String> themes, String gameUrl, boolean cycleOver) {}
}
