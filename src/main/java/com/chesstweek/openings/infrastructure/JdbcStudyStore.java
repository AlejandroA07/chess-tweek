package com.chesstweek.openings.infrastructure;

import com.chesstweek.openings.application.StudyStore;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JdbcStudyStore implements StudyStore {

    private final JdbcTemplate jdbc;

    public JdbcStudyStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public List<StoredStudy> studies(String accountId) {
        return jdbc.query("""
                SELECT study_id, name, author, chapter_count, added_at_ms, fetched_at_ms
                FROM training_study WHERE account_id = ? ORDER BY added_at_ms, study_id
                """, (row, index) -> study(row), accountId);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredStudy> study(String accountId, String studyId) {
        return jdbc.query("""
                SELECT study_id, name, author, chapter_count, added_at_ms, fetched_at_ms
                FROM training_study WHERE account_id = ? AND study_id = ?
                """, (row, index) -> study(row), accountId, studyId).stream().findFirst();
    }

    @Override
    @Transactional
    public void replace(String accountId, StoredStudy study, List<StoredChapter> chapters) {
        Instant addedAt = study(accountId, study.studyId()).map(StoredStudy::addedAt).orElse(study.addedAt());
        deleteRows(accountId, study.studyId());
        jdbc.update("""
                INSERT INTO training_study
                    (account_id, study_id, name, author, chapter_count, added_at_ms, fetched_at_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                accountId, study.studyId(), study.name(), study.author(), chapters.size(),
                addedAt.toEpochMilli(), study.fetchedAt().toEpochMilli());
        var chapterRows = new ArrayList<Object[]>();
        var positionRows = new ArrayList<Object[]>();
        for (StoredChapter chapter : chapters) {
            chapterRows.add(new Object[] {
                accountId, study.studyId(), chapter.chapterIndex(), chapter.name(), chapter.url(),
                chapter.startFen(), chapter.intro(), chapter.movesJson()});
            // A position the main line reaches twice is indexed at its first ply only.
            var seen = new LinkedHashSet<String>();
            for (int ply = 0; ply < chapter.positionKeys().size(); ply++) {
                if (seen.add(chapter.positionKeys().get(ply))) {
                    positionRows.add(new Object[] {
                        accountId, chapter.positionKeys().get(ply), study.studyId(), chapter.chapterIndex(), ply});
                }
            }
        }
        jdbc.batchUpdate("""
                INSERT INTO training_study_chapter
                    (account_id, study_id, chapter_index, name, url, start_fen, intro, moves_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, chapterRows);
        jdbc.batchUpdate("""
                INSERT INTO training_study_position (account_id, position_key, study_id, chapter_index, ply)
                VALUES (?, ?, ?, ?, ?)
                """, positionRows);
    }

    @Override
    @Transactional
    public boolean delete(String accountId, String studyId) {
        return deleteRows(accountId, studyId) > 0;
    }

    private int deleteRows(String accountId, String studyId) {
        jdbc.update("DELETE FROM training_study_position WHERE account_id = ? AND study_id = ?", accountId, studyId);
        jdbc.update("DELETE FROM training_study_chapter WHERE account_id = ? AND study_id = ?", accountId, studyId);
        return jdbc.update("DELETE FROM training_study WHERE account_id = ? AND study_id = ?", accountId, studyId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Hit> hits(String accountId, String positionKey, int limit) {
        return jdbc.query("""
                SELECT p.study_id, p.chapter_index, MIN(p.ply) AS ply
                FROM training_study_position p
                JOIN training_study s ON s.account_id = p.account_id AND s.study_id = p.study_id
                WHERE p.account_id = ? AND p.position_key = ?
                GROUP BY p.study_id, p.chapter_index
                ORDER BY s.added_at_ms, p.study_id, p.chapter_index
                LIMIT ?
                """,
                (row, index) -> new Hit(row.getString("study_id"), row.getInt("chapter_index"), row.getInt("ply")),
                accountId, positionKey, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredChapter> chapter(String accountId, String studyId, int chapterIndex) {
        return jdbc.query("""
                SELECT chapter_index, name, url, start_fen, intro, moves_json
                FROM training_study_chapter WHERE account_id = ? AND study_id = ? AND chapter_index = ?
                """,
                (row, index) -> new StoredChapter(
                        row.getInt("chapter_index"), row.getString("name"), row.getString("url"),
                        row.getString("start_fen"), row.getString("intro"), row.getString("moves_json"), List.of()),
                accountId, studyId, chapterIndex).stream().findFirst();
    }

    private static StoredStudy study(java.sql.ResultSet row) throws java.sql.SQLException {
        return new StoredStudy(
                row.getString("study_id"), row.getString("name"), row.getString("author"),
                row.getInt("chapter_count"), Instant.ofEpochMilli(row.getLong("added_at_ms")),
                Instant.ofEpochMilli(row.getLong("fetched_at_ms")));
    }
}
