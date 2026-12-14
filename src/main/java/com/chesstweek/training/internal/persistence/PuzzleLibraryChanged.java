package com.chesstweek.training.internal.persistence;

/**
 * Published when an import has changed the Puzzle Library and its category counts and ladder index
 * were rebuilt. Listeners run inside the import, so derived data such as pattern families is
 * rebuilt in the same transaction and no second writer races a request.
 */
public record PuzzleLibraryChanged() {}
