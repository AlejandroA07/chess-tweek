package com.chesstweek.games.application;

import java.util.List;

public record GameExportBatch(List<ExportedGame> games, int rejected) {

    public GameExportBatch {
        games = List.copyOf(games);
        if (rejected < 0) {
            throw new IllegalArgumentException("Rejected game count must not be negative");
        }
    }

    public GameExportBatch(List<ExportedGame> games) {
        this(games, 0);
    }
}
