package com.chesstweek.training.internal.thinking;

import java.util.Map;
import java.util.Optional;

import com.chesstweek.training.ThinkingPractice;

/** Validated content: the public catalog and the server-held reference of every position. */
public record ThinkingPracticeContent(
        ThinkingPractice.Catalog catalog,
        Map<String, ThinkingPractice.Position> positions,
        Map<String, ThinkingPractice.Reference> references) {

    public Optional<ThinkingPractice.Position> position(String key) {
        return Optional.ofNullable(key == null ? null : positions.get(key));
    }

    public ThinkingPractice.Reference reference(String key) {
        return references.get(key);
    }
}
