package com.chesstweek.shared.database;

import java.util.List;
import java.util.Set;

/**
 * What a backup holds (docs/specs/backup-restore.md, "What a backup holds"): the owner's data, but
 * not the Lichess Puzzle corpus or the indexes rebuilt from it. The corpus can be downloaded again;
 * only the Puzzles the owner's rows point at, and the built-in ones, are kept.
 */
final class BackupContents {

    /** The corpus Puzzles; a backup keeps only the referenced and built-in ones. */
    static final String PUZZLE = "training_puzzle";
    /** A Puzzle's current observation; kept for the kept Puzzles, without its corpus import. */
    static final String CURRENT = "training_puzzle_current";
    static final String CURRENT_IMPORT = "corpus_import_id";
    /** Theme and opening membership; kept for the kept Puzzles, so a rebuild counts them. */
    static final String CATEGORY_MEMBER = "training_puzzle_category_member";

    /** Left empty: corpus bookkeeping, and indexes rebuilt after a restore and every corpus download. */
    static final Set<String> EMPTY = Set.of(
            "training_puzzle_corpus_import",
            "training_puzzle_corpus_issue",
            "training_puzzle_ladder_member",
            "training_puzzle_ladder_band",
            "training_puzzle_variation_member",
            "training_puzzle_variation_count",
            "training_openings_puzzle_member",
            "training_openings_puzzle_count",
            "training_openings_puzzle_index_state",
            "training_puzzle_family_member",
            "training_puzzle_family_fingerprint",
            "training_puzzle_family_package");

    /** The owner's columns that name a corpus Puzzle: each one keeps its Puzzle in a backup. */
    static final List<Column> PUZZLE_REFERENCES = List.of(
            new Column("training_method_exercise_puzzle", "puzzle_id"),
            new Column("training_openings_puzzle_attempt", "puzzle_id"),
            new Column("training_puzzle_attempt", "puzzle_id"),
            new Column("training_puzzle_collection_member", "puzzle_id"),
            new Column("training_puzzle_fast_ladder_item", "puzzle_id"),
            new Column("training_puzzle_observation", "puzzle_id"),
            new Column("training_puzzle_performance", "puzzle_id"),
            new Column("training_puzzle_session_item", "puzzle_id"),
            new Column("training_puzzle_family_progress", "last_puzzle_id"),
            new Column("training_puzzle_ladder_progress", "last_puzzle_id"),
            new Column("training_puzzle_variation_progress", "last_puzzle_id"));

    /**
     * Columns named like a Puzzle reference that point elsewhere: an Own Puzzle, or an observation
     * that is kept with its Puzzle. Listed so a test can require every such column to be classified.
     */
    static final List<Column> OTHER_PUZZLE_IDS = List.of(
            new Column("training_own_puzzle_attempt", "puzzle_id"),
            new Column("training_own_puzzle_discard", "puzzle_id"),
            new Column("training_own_puzzle_performance", "puzzle_id"),
            new Column("training_own_puzzle_session_item", "puzzle_id"),
            new Column("training_own_puzzle_tactic", "own_puzzle_id"),
            new Column("training_puzzle_tag", "puzzle_id"));

    record Column(String table, String name) {}

    private BackupContents() {}
}
