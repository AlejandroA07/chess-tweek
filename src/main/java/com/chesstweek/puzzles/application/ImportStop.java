package com.chesstweek.puzzles.application;

/**
 * Stops the Puzzle corpus worker. A terminal stop fails the import; otherwise it pauses for
 * resume. Moved from {@link PuzzleCorpusService}.
 */
final class ImportStop extends Exception {
    private static final long serialVersionUID = 1L;

    final String code;
    final boolean terminal;

    ImportStop(String code, boolean terminal) {
        super(code, null, false, false);
        this.code = code;
        this.terminal = terminal;
    }
}
