package com.chesstweek.practice.application;

import java.util.List;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

import com.chesstweek.practice.api.Imports;

/** Imports with their games and positions; every method is scoped to one account. */
public interface ImportStore {

    int count(String accountId);

    /** Stores the import and returns its ID; the games are already stored under their IDs. */
    long create(String accountId, String title, List<Imports.Game> games, List<NewPosition> positions, long now);

    List<Imports.Summary> list(String accountId);

    Optional<Imports.Detail> detail(String accountId, long importId);

    Optional<Imports.GameDetail> game(String accountId, String gameId);

    Optional<PositionRow> position(String accountId, long importId, int number);

    /** Sets a position's progress; a solved position stays solved. */
    void progress(String accountId, long importId, int number, Imports.Progress progress);

    boolean restart(String accountId, long importId);

    void delete(String accountId, long importId);

    /** Removes a deleted game from its import, and the import once nothing is left in it. */
    void removeGame(String accountId, String gameId);

    record NewPosition(String fen, List<String> solution, @Nullable String name, @Nullable String comment) {

        public NewPosition {
            solution = List.copyOf(solution);
        }
    }

    record PositionRow(String fen, List<String> solution) {

        public PositionRow {
            solution = List.copyOf(solution);
        }
    }
}
