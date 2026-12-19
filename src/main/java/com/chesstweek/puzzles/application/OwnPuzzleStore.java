package com.chesstweek.puzzles.application;

import java.util.List;

/** Own Puzzle rows, stored apart from the Lichess Puzzle Library. */
public interface OwnPuzzleStore {

    /**
     * Inserts every row whose source position is not stored yet, with its tactic labels, in one
     * transaction. Returns how many rows were new.
     */
    int insertNew(List<Row> rows, long createdAtMillis);

    /** Every Own Puzzle with its tactic labels, in source order. */
    List<LabelRow> labels();

    /** The tactic labels of the Own Puzzle at one source position; empty when none is stored. */
    List<TacticRow> tactics(String accountId, String gameSource, String gameId, int sourcePly);

    /**
     * Replaces every tactic label of the Own Puzzle at one source position in one transaction.
     * Returns false when no such puzzle is stored.
     */
    boolean replaceTactics(
            String accountId, String gameSource, String gameId, int sourcePly, List<TacticRow> tactics);

    /** The recorded label rules version, or 0 when none is recorded. */
    int labelRulesVersion();

    void recordLabelRulesVersion(int version);

    /** A validated Own Puzzle; {@code solutionUci} is one or three space-separated moves. */
    record Row(
            String accountId,
            String gameSource,
            String gameId,
            int sourcePly,
            long analysisVersionId,
            String positionFen,
            String previousMoveUci,
            String solutionUci,
            String label,
            String phase,
            String openingEco,
            String openingName,
            long gamePlayedAtMillis,
            List<TacticRow> tactics) {

        public Row {
            tactics = List.copyOf(tactics);
        }
    }

    record TacticRow(String theme, String kind) {}

    /** One stored Own Puzzle's source and tactic labels. */
    record LabelRow(
            String accountId, String gameSource, String gameId, int sourcePly, long analysisVersionId,
            List<TacticRow> tactics) {

        public LabelRow {
            tactics = List.copyOf(tactics);
        }
    }
}
