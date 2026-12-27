package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Woodpecker.Kind;
import com.chesstweek.puzzles.api.Woodpecker.ThemeResult;
import com.chesstweek.puzzles.application.WoodpeckerPicker.Candidate;
import com.chesstweek.puzzles.application.WoodpeckerPicker.Picked;
import com.chesstweek.puzzles.application.WoodpeckerStore;

/** The Woodpecker tables (migration V62). The service's transaction covers every change. */
@Repository
public class JdbcWoodpeckerStore implements WoodpeckerStore {

    /** Within the ratings and the library's quality limits; {@code c} is the current observation. */
    private static final String IN_RANGE = """
            c.rating >= ? AND c.rating < ? AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
            """;
    private static final int MAX_PICKED_FOR = 40;
    private static final String WITH_THEME = " AND ' ' || c.source_themes || ' ' LIKE ?";
    private static final String SET = """
            SELECT id, kind, low_rating, high_rating, own_rating, size, created_at_ms, finished_at_ms, closed_at_ms
            FROM training_woodpecker_set WHERE account_id = ?
            """;

    private final JdbcTemplate jdbc;

    public JdbcWoodpeckerStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void lock() {
        // An update takes the lock even when it changes no row; no attempt has the id 0.
        jdbc.update("UPDATE training_woodpecker_attempt SET next_ply = next_ply WHERE id = 0");
    }

    @Override
    public List<Candidate> candidates(PuzzleLibraryFilter.Range ratings, boolean middlegameOnly) {
        List<Object> arguments = inRange(ratings);
        if (middlegameOnly) {
            arguments.add("% middlegame %");
        }
        return jdbc.query("SELECT c.puzzle_id, c.source_themes FROM training_puzzle_current c WHERE " + IN_RANGE
                        + (middlegameOnly ? WITH_THEME : ""),
                (row, number) -> new Candidate(row.getLong(1), List.of(row.getString(2).split(" "))),
                arguments.toArray());
    }

    @Override
    public List<Picked> openings(PuzzleLibraryFilter.Range ratings, List<OpeningCards.Card> cards) {
        // An opening or variation on several cards counts for the first of them.
        Map<Line, String> names = new HashMap<>();
        for (OpeningCards.Card card : cards) {
            String name = pickedFor(card.name());
            names.putIfAbsent(new Line(card.key(), card.playedSide()), name);
            for (OpeningCards.Variation variation : card.variations()) {
                names.putIfAbsent(new Line(variation.key(), card.playedSide()), name);
            }
        }
        List<Object> arguments = inRange(ratings);
        arguments.add("% opening %");
        List<Picked> picked = new ArrayList<>();
        // position_fen is the position after the setup move, so its side to move is the owner's.
        jdbc.query("""
                SELECT c.puzzle_id, c.source_opening_tags,
                       substr(p.position_fen, instr(p.position_fen, ' ') + 1, 1) = 'w'
                FROM training_puzzle_current c JOIN training_puzzle p ON p.id = c.puzzle_id
                WHERE c.source_opening_tags <> '' AND\s""" + IN_RANGE + WITH_THEME, row -> {
                    Color side = row.getBoolean(3) ? Color.WHITE : Color.BLACK;
                    for (String tag : row.getString(2).split(" ")) {
                        String name = names.get(new Line(tag, side));
                        if (name != null) {
                            picked.add(new Picked(row.getLong(1), name));
                            break;
                        }
                    }
                }, arguments.toArray());
        return picked;
    }

    /** An opening or variation tag, with the side to move in its Puzzles. */
    private record Line(String key, Color side) {}

    /** A name as the picked_for column can hold it. */
    private static String pickedFor(String name) {
        return name.codePointCount(0, name.length()) <= MAX_PICKED_FOR ? name
                : name.substring(0, name.offsetByCodePoints(0, MAX_PICKED_FOR));
    }

    private List<Object> inRange(PuzzleLibraryFilter.Range ratings) {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        return new ArrayList<>(List.of(ratings.low(), ratings.high(),
                filter.maxDeviation(), filter.minPopularity(), filter.minPlays()));
    }

    @Override
    public void create(NewSet set) {
        jdbc.update("""
                DELETE FROM training_woodpecker_attempt WHERE set_id IN (
                    SELECT id FROM training_woodpecker_set
                    WHERE account_id = ? AND kind = ? AND closed_at_ms IS NULL)
                """, set.accountId(), set.kind().key());
        jdbc.update("""
                UPDATE training_woodpecker_set SET closed_at_ms = ?
                WHERE account_id = ? AND kind = ? AND closed_at_ms IS NULL
                """, set.nowMs(), set.accountId(), set.kind().key());
        long id = jdbc.queryForObject("""
                INSERT INTO training_woodpecker_set
                    (account_id, kind, low_rating, high_rating, own_rating, size, created_at_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, set.accountId(), set.kind().key(), set.ratings().low(), set.ratings().high(),
                set.ownRating(), set.puzzles().size(), set.nowMs());
        List<Object[]> rows = new ArrayList<>();
        for (Picked picked : set.puzzles()) {
            rows.add(new Object[] {id, rows.size() + 1, picked.puzzleId(), picked.pickedFor()});
        }
        jdbc.batchUpdate("""
                INSERT INTO training_woodpecker_puzzle (set_id, position, puzzle_id, picked_for) VALUES (?, ?, ?, ?)
                """, rows);
        jdbc.update("INSERT INTO training_woodpecker_cycle (set_id, number, target_days) VALUES (?, 1, ?)",
                id, set.targetDays());
    }

    @Override
    public List<SetRow> sets(String accountId) {
        return jdbc.query(SET + " ORDER BY id DESC", JdbcWoodpeckerStore::set, accountId);
    }

    @Override
    public Optional<SetRow> set(String accountId, long setId) {
        return jdbc.query(SET + " AND id = ?", JdbcWoodpeckerStore::set, accountId, setId).stream().findFirst();
    }

    private static SetRow set(ResultSet row, int number) throws SQLException {
        Long ownRating = nullable(row, 5);
        return new SetRow(row.getLong(1), Kind.fromKey(row.getString(2)).orElseThrow(), row.getInt(3), row.getInt(4),
                ownRating == null ? null : Integer.valueOf(ownRating.intValue()), row.getInt(6), row.getLong(7),
                nullable(row, 8), nullable(row, 9));
    }

    @Override
    public List<CycleRow> cycles(String accountId, @Nullable Long setId) {
        return jdbc.query("""
                SELECT c.set_id, c.number, c.target_days, c.target_ms, c.started_at_ms, c.finished_at_ms,
                       COUNT(r.position), COALESCE(SUM(r.solved), 0), COALESCE(SUM(r.points), 0),
                       COALESCE(SUM(r.max_points), 0), COALESCE(SUM(r.elapsed_ms), 0)
                FROM training_woodpecker_set s
                JOIN training_woodpecker_cycle c ON c.set_id = s.id
                LEFT JOIN training_woodpecker_result r ON r.set_id = c.set_id AND r.cycle = c.number
                WHERE s.account_id = ? AND (? IS NULL OR s.id = ?)
                GROUP BY c.set_id, c.number ORDER BY c.set_id, c.number
                """, (row, number) -> new CycleRow(row.getLong(1), row.getInt(2), row.getInt(3), nullable(row, 4),
                        nullable(row, 5), nullable(row, 6), row.getInt(7), row.getInt(8), row.getInt(9),
                        row.getInt(10), row.getLong(11)),
                accountId, setId, setId);
    }

    @Override
    public List<ThemeResult> themes(long setId) {
        return jdbc.query("""
                SELECT r.cycle, p.picked_for, COUNT(*), SUM(r.solved)
                FROM training_woodpecker_result r
                JOIN training_woodpecker_puzzle p ON p.set_id = r.set_id AND p.position = r.position
                WHERE r.set_id = ? GROUP BY r.cycle, p.picked_for ORDER BY r.cycle, p.picked_for
                """, (row, number) -> new ThemeResult(row.getInt(1), row.getString(2), row.getInt(3), row.getInt(4)),
                setId);
    }

    @Override
    public void trim(long setId, int size) {
        jdbc.update("DELETE FROM training_woodpecker_attempt WHERE set_id = ?", setId);
        jdbc.update("DELETE FROM training_woodpecker_puzzle WHERE set_id = ? AND position > ?", setId, size);
        jdbc.update("UPDATE training_woodpecker_set SET size = ? WHERE id = ?", size, setId);
    }

    @Override
    public void finishCycle(long setId, int cycle, long finishedAtMs, boolean finishesSet) {
        jdbc.update("UPDATE training_woodpecker_cycle SET finished_at_ms = ? WHERE set_id = ? AND number = ?",
                finishedAtMs, setId, cycle);
        if (finishesSet) {
            jdbc.update("UPDATE training_woodpecker_set SET finished_at_ms = ? WHERE id = ?", finishedAtMs, setId);
        }
    }

    @Override
    public void addCycle(long setId, int cycle, int targetDays, long targetMillis) {
        jdbc.update("""
                INSERT INTO training_woodpecker_cycle (set_id, number, target_days, target_ms) VALUES (?, ?, ?, ?)
                """, setId, cycle, targetDays, targetMillis);
    }

    @Override
    public void startCycle(long setId, int cycle, long startedAtMs) {
        jdbc.update("UPDATE training_woodpecker_cycle SET started_at_ms = ? WHERE set_id = ? AND number = ?",
                startedAtMs, setId, cycle);
    }

    @Override
    public long open(long setId, int cycle, int position, long nowMs) {
        jdbc.update("DELETE FROM training_woodpecker_attempt WHERE set_id = ?", setId);
        return jdbc.queryForObject("""
                INSERT INTO training_woodpecker_attempt (set_id, cycle, position, running_since_ms)
                VALUES (?, ?, ?, ?) RETURNING id
                """, Long.class, setId, cycle, position, nowMs);
    }

    @Override
    public long puzzleId(long setId, int position) {
        return jdbc.queryForObject(
                "SELECT puzzle_id FROM training_woodpecker_puzzle WHERE set_id = ? AND position = ?",
                Long.class, setId, position);
    }

    @Override
    public Optional<AttemptRow> attempt(String accountId, long attemptId) {
        return jdbc.query("""
                SELECT a.id, a.set_id, a.cycle, a.position, s.size, p.puzzle_id, a.next_ply, a.elapsed_ms,
                       a.running_since_ms
                FROM training_woodpecker_attempt a
                JOIN training_woodpecker_set s ON s.id = a.set_id
                JOIN training_woodpecker_puzzle p ON p.set_id = a.set_id AND p.position = a.position
                WHERE s.account_id = ? AND a.id = ? AND s.closed_at_ms IS NULL
                """, (row, number) -> new AttemptRow(row.getLong(1), row.getLong(2), row.getInt(3), row.getInt(4),
                        row.getInt(5), row.getLong(6), row.getInt(7), row.getLong(8), nullable(row, 9)),
                accountId, attemptId).stream().findFirst();
    }

    @Override
    public boolean advance(AttemptRow attempt, int nextPly) {
        return jdbc.update("UPDATE training_woodpecker_attempt SET next_ply = ? WHERE id = ? AND next_ply = ?",
                nextPly, attempt.id(), attempt.nextPly()) == 1;
    }

    @Override
    public void clock(long attemptId, long elapsedMillis, @Nullable Long runningSinceMs) {
        jdbc.update("UPDATE training_woodpecker_attempt SET elapsed_ms = ?, running_since_ms = ? WHERE id = ?",
                elapsedMillis, runningSinceMs, attemptId);
    }

    @Override
    public boolean finish(AttemptRow attempt, ResultRow result) {
        if (jdbc.update("DELETE FROM training_woodpecker_attempt WHERE id = ? AND next_ply = ?",
                attempt.id(), attempt.nextPly()) == 0) {
            return false;
        }
        jdbc.update("""
                INSERT INTO training_woodpecker_result
                    (set_id, cycle, position, solved, points, max_points, elapsed_ms, finished_at_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, attempt.setId(), attempt.cycle(), attempt.position(), result.solved() ? 1 : 0, result.points(),
                result.maxPoints(), result.elapsedMillis(), result.finishedAtMs());
        return true;
    }

    private static @Nullable Long nullable(ResultSet row, int column) throws SQLException {
        long value = row.getLong(column);
        return row.wasNull() ? null : Long.valueOf(value);
    }
}
