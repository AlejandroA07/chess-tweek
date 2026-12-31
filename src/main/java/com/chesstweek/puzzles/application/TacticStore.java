package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Tactics.Choice;
import com.chesstweek.puzzles.api.Tactics.SetState;
import com.chesstweek.puzzles.api.Tactics.Size;

/**
 * The patterns of the tactics' Puzzles, and each account's sets (migrations V78 and V79). Fingerprints are
 * written inside every import and, when missing, at startup; the members are rebuilt from them and the
 * pattern index ({@code training_puzzle_ladder_member}), so they are only current Puzzles that pass the
 * library's filter, of the tactic's Theme.
 */
public interface TacticStore {

    /**
     * The tactic's Puzzles in the pattern index within the bands' rating range that have no fingerprint of
     * {@code rulesVersion}, by Puzzle ID.
     */
    List<Long> pendingFingerprints(String tactic, int rulesVersion);

    /**
     * The tactic's stored Puzzles that will be in the pattern index within the bands' rating range once
     * {@code filter} is the library's, and that have no fingerprint of {@code rulesVersion}, by Puzzle ID.
     */
    List<Long> pendingFingerprints(String tactic, int rulesVersion, PuzzleLibraryFilter filter);

    /** The positions and solutions of the given Puzzles; unknown IDs are left out. */
    List<PuzzleMoves> puzzles(List<Long> puzzleIds);

    /** Stores fingerprints, replacing any earlier fingerprint of the same Puzzles. */
    void saveFingerprints(String tactic, int rulesVersion, List<Fingerprint> fingerprints);

    /** Rebuilds the tactic's members and sizes from its fingerprints of {@code rulesVersion} ({@link TacticChoices}). */
    void rebuildMembers(String tactic, int rulesVersion);

    /** Whether the tactic has no members, though its fingerprints give some. */
    boolean membersMissing(String tactic);

    /** Every size within the feature's bands. */
    List<Size> sizes();

    /** The choice's Puzzles that are not Mastered for the account, in no order. */
    List<TacticSetPicker.Candidate> candidates(String accountId, Choice choice);

    /** The account's present set for the choice and its order. */
    Optional<SetState> set(String accountId, Choice choice);

    /** Stores a new set with the next number in place of the choice's present one. */
    void replaceSet(String accountId, Choice choice, List<Long> puzzleIds, long nowMillis);

    /** The set's first Puzzle that was not started. */
    Optional<Item> nextItem(String accountId, Choice choice);

    /** Records the attempt that started an item. */
    void started(Item item, long attemptId);

    /** Takes a Puzzle that is no longer stored out of its set. */
    void remove(Item item);

    /** One Puzzle's position and solution, for fingerprinting. */
    record PuzzleMoves(long puzzleId, String positionFen, List<String> solution) {}

    /** One computed fingerprint; {@code key} is null when the Puzzle shows no pattern. */
    record Fingerprint(long puzzleId, String key, int pieces, int plies) {}

    /** A place in a set. */
    record Item(long setId, int position, long puzzleId) {}
}
