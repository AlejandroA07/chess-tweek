package com.chesstweek.training.internal.studies;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Scripted upstream answers that record every request. */
class FakeSources implements SourceClients {

    final List<String> calls = new ArrayList<>();
    String pgn = StudyPgnTest.EXPORT;
    final Map<String, Long> pages = new LinkedHashMap<>();
    String text = "The London System is a solid setup.";
    SourceClientException failure;

    @Override
    public String studyPgn(String studyId) {
        calls.add("study " + studyId);
        fail();
        return pgn;
    }

    @Override
    public Map<String, Long> existingPages(List<String> titles) {
        calls.add("exists " + titles.size());
        fail();
        var found = new LinkedHashMap<String, Long>();
        titles.stream().filter(pages::containsKey).forEach(title -> found.put(title, pages.get(title)));
        return found;
    }

    @Override
    public String pageText(String title) {
        calls.add("text " + title);
        fail();
        return text;
    }

    private void fail() {
        if (failure != null) {
            throw failure;
        }
    }
}
