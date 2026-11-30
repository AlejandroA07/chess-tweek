package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** Saved Lichess studies per account: studies, their chapters, and the positions they cover. */
public interface StudyStore {

    List<StoredStudy> studies(String accountId);

    /** Replaces the study, its chapters, and its positions in one transaction. */
    void replace(String accountId, StoredStudy study, List<StoredChapter> chapters);

    boolean delete(String accountId, String studyId);

    /** Each chapter whose main line reaches the position, at its first such ply, at most {@code limit}. */
    List<Hit> hits(String accountId, String positionKey, int limit);

    Optional<StoredStudy> study(String accountId, String studyId);

    Optional<StoredChapter> chapter(String accountId, String studyId, int chapterIndex);

    record StoredStudy(
            String studyId, String name, String author, int chapterCount, Instant addedAt, Instant fetchedAt) {}

    /** {@code positionKeys} holds the start and the position after each move; not read back. */
    record StoredChapter(
            int chapterIndex,
            String name,
            String url,
            String startFen,
            String intro,
            String movesJson,
            List<String> positionKeys) {

        public StoredChapter {
            positionKeys = List.copyOf(positionKeys);
        }
    }

    record Hit(String studyId, int chapterIndex, int ply) {}
}
