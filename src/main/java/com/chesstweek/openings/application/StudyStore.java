package com.chesstweek.openings.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** Saved Lichess studies per account: studies, their chapters, and the positions they cover. */
public interface StudyStore {

    List<StoredStudy> studies(String accountId);

    /** Replaces the study, its chapters, and its positions in one transaction. */
    void replace(String accountId, StoredStudy study, List<StoredChapter> chapters);

    boolean delete(String accountId, String studyId);

    /**
     * Each chapter with a line at the position, at most {@code limit}: first those whose main line
     * reaches it, then those only side lines reach.
     */
    List<Hit> hits(String accountId, String positionKey, int limit);

    /** The chapter's side lines at the position, in their order, at most {@code limit}. */
    List<SideHit> sideHits(String accountId, String positionKey, String studyId, int chapterIndex, int limit);

    /** One side line of a chapter, without its positions. */
    Optional<StoredSideLine> sideLine(String accountId, String studyId, int chapterIndex, int lineIndex);

    Optional<StoredStudy> study(String accountId, String studyId);

    Optional<StoredChapter> chapter(String accountId, String studyId, int chapterIndex);

    /** {@code sideLineCount} is null for a study saved before side lines were kept. */
    record StoredStudy(
            String studyId, String name, String author, int chapterCount, Integer sideLineCount, int sideLinesLeftOut,
            Instant addedAt, Instant fetchedAt) {}

    /**
     * {@code positionKeys} holds the start and the position after each move; neither it nor
     * {@code sideLines} is read back.
     */
    record StoredChapter(
            int chapterIndex,
            String name,
            String url,
            String startFen,
            String intro,
            String movesJson,
            List<String> positionKeys,
            List<StoredSideLine> sideLines) {

        public StoredChapter {
            positionKeys = List.copyOf(positionKeys);
            sideLines = List.copyOf(sideLines);
        }
    }

    /**
     * A side line leaves line {@code parentIndex}, 0 for the main line, {@code branchPly} moves from
     * the chapter's start. {@code positionKeys} starts at the position it leaves.
     */
    record StoredSideLine(int lineIndex, int parentIndex, int branchPly, String movesJson, List<String> positionKeys) {

        public StoredSideLine {
            positionKeys = List.copyOf(positionKeys);
        }
    }

    /**
     * {@code mainPly} is the main line's first ply there, or null when only side lines reach it.
     * {@code chapters} counts every chapter at the position, those beyond the limit included.
     */
    record Hit(String studyId, int chapterIndex, Integer mainPly, int sideLines, int chapters) {}

    record SideHit(StoredSideLine line, int ply) {}
}
