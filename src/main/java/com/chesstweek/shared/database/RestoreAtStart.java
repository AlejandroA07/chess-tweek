package com.chesstweek.shared.database;

/**
 * Whether this start replaced the database with a backup (docs/specs/backup-restore.md). A
 * restored database has no Lichess Puzzle corpus indexes, so the Puzzle module rebuilds them.
 */
public record RestoreAtStart(boolean restored) {}
