package com.chesstweek.training.internal.thinking;

import java.util.List;
import java.util.Map;

/** The JSON shape of {@code training/thinking-practice.json}; validated by the loader. */
record ThinkingPracticeDefinition(
        String key,
        int version,
        String title,
        String attribution,
        List<RoutineStepDefinition> routine,
        List<ThemeDefinition> themes,
        List<PositionDefinition> positions) {

    record RoutineStepDefinition(String key, String title, String cue, List<String> questions) {}

    record ThemeDefinition(String key, String title, String description) {}

    record PositionDefinition(
            String key,
            String theme,
            String stage,
            SourceDefinition source,
            String previousFen,
            String lastMove,
            List<String> acceptedMoves,
            List<String> referenceLine,
            Map<String, String> steps,
            String summary) {}

    record SourceDefinition(String kind, String gameId, String puzzleId, int ply) {}
}
