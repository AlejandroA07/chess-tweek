package com.chesstweek.openings.infrastructure;

import com.chesstweek.openings.application.StudyStore;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
                SELECT study_id, name, author, chapter_count, side_line_count, side_lines_left_out,
                       added_at_ms, fetched_at_ms
                FROM training_study WHERE account_id = ? ORDER BY added_at_ms, study_id
                """, (row, index) -> study(row), accountId);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredStudy> study(String accountId, String studyId) {
        return jdbc.query("""
                SELECT study_id, name, author, chapter_count, side_line_count, side_lines_left_out,
                       added_at_ms, fetched_at_ms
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
                    (account_id, study_id, name, author, chapter_count, side_line_count, side_lines_left_out,
                     added_at_ms, fetched_at_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                accountId, study.studyId(), study.name(), study.author(), chapters.size(),
                study.sideLineCount(), study.sideLinesLeftOut(),
                addedAt.toEpochMilli(), study.fetchedAt().toEpochMilli());
        var chapterRows = new ArrayList<Object[]>();
        var positionRows = new ArrayList<Object[]>();
        var sideLineRows = new ArrayList<Object[]>();
        var sidePositionRows = new ArrayList<Object[]>();
        for (StoredChapter chapter : chapters) {
            chapterRows.add(new Object[] {
                accountId, study.studyId(), chapter.chapterIndex(), chapter.name(), chapter.url(),
                chapter.startFen(), chapter.intro(), chapter.movesJson()});
            firstPlies(chapter.positionKeys()).forEach((key, ply) -> positionRows.add(new Object[] {
                accountId, key, study.studyId(), chapter.chapterIndex(), ply}));
            for (StoredSideLine line : chapter.sideLines()) {
                sideLineRows.add(new Object[] {
                    accountId, study.studyId(), chapter.chapterIndex(), line.lineIndex(), line.parentIndex(),
                    line.branchPly(), line.movesJson()});
                firstPlies(line.positionKeys()).forEach((key, ply) -> sidePositionRows.add(new Object[] {
                    accountId, key, study.studyId(), chapter.chapterIndex(), line.lineIndex(), line.branchPly() + ply}));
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
        jdbc.batchUpdate("""
                INSERT INTO training_study_side_line
                    (account_id, study_id, chapter_index, line_index, parent_index, branch_ply, moves_json)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, sideLineRows);
        jdbc.batchUpdate("""
                INSERT INTO training_study_side_position
                    (account_id, position_key, study_id, chapter_index, line_index, ply)
                VALUES (?, ?, ?, ?, ?, ?)
                """, sidePositionRows);
    }

    /** Each position with its first ply: one a line reaches twice is indexed once. */
    private static Map<String, Integer> firstPlies(List<String> positionKeys) {
        var plies = new LinkedHashMap<String, Integer>();
        for (int ply = 0; ply < positionKeys.size(); ply++) {
            plies.putIfAbsent(positionKeys.get(ply), ply);
        }
        return plies;
    }

    @Override
    @Transactional
    public boolean delete(String accountId, String studyId) {
        // A refresh keeps the study's place on the owner's opening cards; only removing it takes that away.
        jdbc.update("DELETE FROM training_opening_card_study WHERE account_id = ? AND study_id = ?", accountId, studyId);
        return deleteRows(accountId, studyId) > 0;
    }

    private int deleteRows(String accountId, String studyId) {
        jdbc.update("DELETE FROM training_study_side_position WHERE account_id = ? AND study_id = ?", accountId, studyId);
        jdbc.update("DELETE FROM training_study_side_line WHERE account_id = ? AND study_id = ?", accountId, studyId);
        jdbc.update("DELETE FROM training_study_position WHERE account_id = ? AND study_id = ?", accountId, studyId);
        jdbc.update("DELETE FROM training_study_chapter WHERE account_id = ? AND study_id = ?", accountId, studyId);
        return jdbc.update("DELETE FROM training_study WHERE account_id = ? AND study_id = ?", accountId, studyId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Hit> hits(String accountId, String positionKey, int limit) {
        return jdbc.query("""
                SELECT p.study_id, p.chapter_index, MIN(p.main_ply) AS main_ply, SUM(p.side) AS side_lines,
                       COUNT(*) OVER () AS chapters
                FROM (
                    SELECT account_id, study_id, chapter_index, ply AS main_ply, 0 AS side
                    FROM training_study_position WHERE account_id = ? AND position_key = ?
                    UNION ALL
                    SELECT account_id, study_id, chapter_index, NULL, 1
                    FROM training_study_side_position WHERE account_id = ? AND position_key = ?
                ) p
                JOIN training_study s ON s.account_id = p.account_id AND s.study_id = p.study_id
                GROUP BY p.study_id, p.chapter_index
                ORDER BY MIN(p.main_ply) IS NULL, s.added_at_ms, p.study_id, p.chapter_index
                LIMIT ?
                """,
                (row, index) -> new Hit(row.getString("study_id"), row.getInt("chapter_index"),
                        integer(row, "main_ply"), row.getInt("side_lines"), row.getInt("chapters")),
                accountId, positionKey, accountId, positionKey, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SideHit> sideHits(String accountId, String positionKey, String studyId, int chapterIndex, int limit) {
        return jdbc.query("""
                SELECT l.line_index, l.parent_index, l.branch_ply, l.moves_json, p.ply
                FROM training_study_side_position p
                JOIN training_study_side_line l ON l.account_id = p.account_id AND l.study_id = p.study_id
                    AND l.chapter_index = p.chapter_index AND l.line_index = p.line_index
                WHERE p.account_id = ? AND p.position_key = ? AND p.study_id = ? AND p.chapter_index = ?
                ORDER BY p.line_index
                LIMIT ?
                """,
                (row, index) -> new SideHit(sideLine(row), row.getInt("ply")),
                accountId, positionKey, studyId, chapterIndex, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredSideLine> sideLine(String accountId, String studyId, int chapterIndex, int lineIndex) {
        return jdbc.query("""
                SELECT line_index, parent_index, branch_ply, moves_json
                FROM training_study_side_line
                WHERE account_id = ? AND study_id = ? AND chapter_index = ? AND line_index = ?
                """,
                (row, index) -> sideLine(row), accountId, studyId, chapterIndex, lineIndex).stream().findFirst();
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
                        row.getString("start_fen"), row.getString("intro"), row.getString("moves_json"),
                        List.of(), List.of()),
                accountId, studyId, chapterIndex).stream().findFirst();
    }

    private static StoredSideLine sideLine(ResultSet row) throws SQLException {
        return new StoredSideLine(row.getInt("line_index"), row.getInt("parent_index"), row.getInt("branch_ply"),
                row.getString("moves_json"), List.of());
    }

    private static Integer integer(ResultSet row, String column) throws SQLException {
        int value = row.getInt(column);
        return row.wasNull() ? null : value;
    }

    private static StoredStudy study(ResultSet row) throws SQLException {
        return new StoredStudy(
                row.getString("study_id"), row.getString("name"), row.getString("author"),
                row.getInt("chapter_count"), integer(row, "side_line_count"), row.getInt("side_lines_left_out"),
                Instant.ofEpochMilli(row.getLong("added_at_ms")),
                Instant.ofEpochMilli(row.getLong("fetched_at_ms")));
    }
}
