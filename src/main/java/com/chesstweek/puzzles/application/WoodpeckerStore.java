package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Woodpecker.Kind;
import com.chesstweek.puzzles.api.Woodpecker.ThemeResult;

/** The Woodpecker sets, their cycles, results and open Puzzles (migration V62). */
public interface WoodpeckerStore {

    /**
     * Takes the database's write lock. Every change calls it before its first read: SQLite refuses to
     * write in a transaction that read before another one, such as a library import, wrote.
     */
    void lock();

    /** The library's Puzzles in a range, within its quality limits. */
    List<WoodpeckerPicker.Candidate> candidates(PuzzleLibraryFilter.Range ratings, boolean middlegameOnly);

    /** The Opening Puzzles of the cards' openings and variations with the owner's side to move, for the opening's name. */
    List<WoodpeckerPicker.Picked> openings(PuzzleLibraryFilter.Range ratings, List<OpeningCards.Card> cards);

    /** Closes the kind's current set and saves the new one with its first cycle. */
    void create(NewSet set);

    /** Every set, newest first. */
    List<SetRow> sets(String accountId);

    Optional<SetRow> set(String accountId, long setId);

    /** Every cycle of the account's sets, or of one, in order. */
    List<CycleRow> cycles(String accountId, @Nullable Long setId);

    List<ThemeResult> themes(long setId);

    /** Ends a first cycle that ran out of time: the Puzzles done in it become the set. */
    void trim(long setId, int size);

    void finishCycle(long setId, int cycle, long finishedAtMs, boolean finishesSet);

    void addCycle(long setId, int cycle, int targetDays, long targetMillis);

    void startCycle(long setId, int cycle, long startedAtMs);

    /** Replaces the set's open Puzzle and returns the new attempt's id. */
    long open(long setId, int cycle, int position, long nowMs);

    long puzzleId(long setId, int position);

    /** An open attempt of a set that is not closed. */
    Optional<AttemptRow> attempt(String accountId, long attemptId);

    /** False when the attempt moved on meanwhile. */
    boolean advance(AttemptRow attempt, int nextPly);

    void clock(long attemptId, long elapsedMillis, @Nullable Long runningSinceMs);

    /** Saves the result and closes the attempt; false when it is closed already. */
    boolean finish(AttemptRow attempt, ResultRow result);

    record NewSet(
            String accountId, Kind kind, PuzzleLibraryFilter.Range ratings, @Nullable Integer ownRating,
            List<WoodpeckerPicker.Picked> puzzles, int targetDays, long nowMs) {}

    record SetRow(
            long id, Kind kind, int low, int high, @Nullable Integer ownRating, int size, long createdAtMs,
            @Nullable Long finishedAtMs, @Nullable Long closedAtMs) {}

    record CycleRow(
            long setId, int number, int targetDays, @Nullable Long targetMillis, @Nullable Long startedAtMs,
            @Nullable Long finishedAtMs, int done, int solved, int points, int maxPoints, long elapsedMillis) {}

    record AttemptRow(
            long id, long setId, int cycle, int position, int size, long puzzleId, int nextPly, long elapsedMillis,
            @Nullable Long runningSinceMs) {}

    record ResultRow(boolean solved, int points, int maxPoints, long elapsedMillis, long finishedAtMs) {}
}
