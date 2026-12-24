package com.chesstweek.puzzles.application;

/**
 * Published when an import has changed the Puzzle Library and its category counts and pattern index
 * were rebuilt. Listeners run inside the import, so derived data such as pattern families is
 * rebuilt in the same transaction and no second writer races a request.
 */
public record PuzzleLibraryChanged() {}
