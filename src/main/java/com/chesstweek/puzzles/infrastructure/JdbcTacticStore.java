package com.chesstweek.puzzles.infrastructure;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Tactics.Band;
import com.chesstweek.puzzles.api.Tactics.Choice;
import com.chesstweek.puzzles.api.Tactics.SetState;
import com.chesstweek.puzzles.api.Tactics.Size;
import com.chesstweek.puzzles.application.TacticChoices;
import com.chesstweek.puzzles.application.TacticSetPicker;
import com.chesstweek.puzzles.application.TacticStore;

/**
 * The tactics' patterns, members and sets (migrations V78 and V79). Fingerprints are written inside every import
 * and, when missing, at startup; {@code family_key} there is a Puzzle's whole pattern, named before the
 * tactics had choices. The members are rebuilt from them and the pattern index
 * ({@code training_puzzle_ladder_member}).
 */
@Repository
public class JdbcTacticStore implements TacticStore {

    private static final int BAND_WIDTH = PuzzleLibraryFilter.BAND_WIDTH;
    private static final int PATTERN_BATCH = 1_000;

    /** A set's band when it has every rating. */
    private static final int ALL_RATINGS = 0;

    /** One choice's set; the empty text is mixed. */
    private static final String OF_CHOICE = "account_id = ? AND motif = ? AND first_choice = ? "
            + "AND second_choice = ? AND band = ? AND play_order = ?";

    private final JdbcTemplate jdbc;

    JdbcTacticStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Long> pendingFingerprints(String tactic, int rulesVersion) {
        List<Band> bands = bands();
        return jdbc.queryForList("""
                SELECT l.puzzle_id
                FROM training_puzzle_category category
                JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                LEFT JOIN training_puzzle_family_fingerprint f
                  ON f.motif = ? AND f.puzzle_id = l.puzzle_id
                WHERE category.kind = 'theme' AND category.classification_key = ?
                  AND l.rating >= ? AND l.rating < ?
                  AND (f.puzzle_id IS NULL OR f.rules_version <> ?)
                ORDER BY l.puzzle_id
                """, Long.class, tactic, tactic, bands.getFirst().low(), bands.getLast().high(), rulesVersion);
    }

    @Override
    public List<Long> pendingFingerprints(String tactic, int rulesVersion, PuzzleLibraryFilter filter) {
        List<Band> bands = PuzzleLibraryFilter.bands(
                FeatureRanges.after(jdbc, filter).get(PuzzleFeature.TACTIC_PATTERNS));
        return jdbc.queryForList("""
                SELECT m.puzzle_id
                FROM training_puzzle_category category
                JOIN training_puzzle_category_member m ON m.category_id = category.id
                JOIN training_puzzle_current c ON c.puzzle_id = m.puzzle_id
                LEFT JOIN training_puzzle_family_fingerprint f
                  ON f.motif = ? AND f.puzzle_id = m.puzzle_id
                WHERE category.kind = 'theme' AND category.classification_key = ?
                  AND c.rating >= ? AND c.rating < ?
                  AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
                  AND (f.puzzle_id IS NULL OR f.rules_version <> ?)
                ORDER BY m.puzzle_id
                """, Long.class, tactic, tactic, bands.getFirst().low(), bands.getLast().high(),
                filter.maxDeviation(), filter.minPopularity(), filter.minPlays(), rulesVersion);
    }

    @Override
    public List<PuzzleMoves> puzzles(List<Long> puzzleIds) {
        if (puzzleIds.isEmpty()) {
            return List.of();
        }
        String placeholders = String.join(", ", Collections.nCopies(puzzleIds.size(), "?"));
        return jdbc.query("""
                SELECT id, position_fen, solution_uci FROM training_puzzle WHERE id IN (%s)
                """.formatted(placeholders),
                (row, number) -> new PuzzleMoves(
                        row.getLong(1), row.getString(2), List.of(row.getString(3).split(" "))),
                puzzleIds.toArray());
    }

    @Transactional
    @Override
    public void saveFingerprints(String tactic, int rulesVersion, List<Fingerprint> fingerprints) {
        jdbc.batchUpdate("""
                INSERT INTO training_puzzle_family_fingerprint (
                    motif, puzzle_id, rules_version, family_key, pieces, plies
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (motif, puzzle_id) DO UPDATE SET
                    rules_version = excluded.rules_version,
                    family_key = excluded.family_key,
                    pieces = excluded.pieces,
                    plies = excluded.plies
                """, fingerprints, fingerprints.size(), (statement, fingerprint) -> {
                    statement.setString(1, tactic);
                    statement.setLong(2, fingerprint.puzzleId());
                    statement.setInt(3, rulesVersion);
                    statement.setString(4, fingerprint.key());
                    statement.setInt(5, fingerprint.pieces());
                    statement.setInt(6, fingerprint.plies());
                });
    }

    @Transactional
    @Override
    public void rebuildMembers(String tactic, int rulesVersion) {
        List<Band> bands = bands();
        int low = bands.getFirst().low();
        for (String table : List.of("training_tactic_size", "training_tactic_member", "training_tactic_pattern")) {
            jdbc.update("DELETE FROM " + table + " WHERE motif = ?", tactic);
        }
        savePatterns(tactic, rulesVersion);
        jdbc.update("""
                INSERT INTO training_tactic_member (
                    motif, band, first_choice, second_choice, puzzle_id, pieces, plies, rating
                )
                SELECT p.motif, (l.rating - ?) / ? * ? + ?, p.first_choice, p.second_choice,
                       l.puzzle_id, f.pieces, f.plies, l.rating
                FROM training_puzzle_category category
                JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                JOIN training_puzzle_family_fingerprint f
                  ON f.motif = ? AND f.puzzle_id = l.puzzle_id AND f.rules_version = ?
                JOIN training_tactic_pattern p ON p.motif = f.motif AND p.family_key = f.family_key
                WHERE category.kind = 'theme' AND category.classification_key = ?
                  AND l.rating >= ? AND l.rating < ?
                """, low, BAND_WIDTH, BAND_WIDTH, low, tactic, rulesVersion, tactic, low, bands.getLast().high());
        jdbc.update("""
                INSERT INTO training_tactic_size (motif, band, first_choice, second_choice, puzzle_count)
                SELECT motif, band, first_choice, second_choice, COUNT(*) FROM training_tactic_member
                WHERE motif = ? GROUP BY band, first_choice, second_choice
                """, tactic);
    }

    /** The choices of each different fingerprint; there are far fewer of them than Puzzles. */
    private void savePatterns(String tactic, int rulesVersion) {
        List<Object[]> patterns = new ArrayList<>();
        for (String key : jdbc.queryForList("""
                SELECT DISTINCT family_key FROM training_puzzle_family_fingerprint
                WHERE motif = ? AND rules_version = ? AND family_key IS NOT NULL
                """, String.class, tactic, rulesVersion)) {
            TacticChoices.of(tactic, key).ifPresent(choices ->
                    patterns.add(new Object[] {tactic, key, choices.first(), text(choices.second())}));
        }
        for (int start = 0; start < patterns.size(); start += PATTERN_BATCH) {
            jdbc.batchUpdate("""
                    INSERT INTO training_tactic_pattern (motif, family_key, first_choice, second_choice)
                    VALUES (?, ?, ?, ?)
                    """, patterns.subList(start, Math.min(patterns.size(), start + PATTERN_BATCH)));
        }
    }

    @Override
    public boolean membersMissing(String tactic) {
        List<Band> bands = bands();
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT NOT EXISTS (SELECT 1 FROM training_tactic_size WHERE motif = ?) AND EXISTS (
                    SELECT 1
                    FROM training_puzzle_category category
                    JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                    JOIN training_puzzle_family_fingerprint f ON f.motif = ? AND f.puzzle_id = l.puzzle_id
                    WHERE category.kind = 'theme' AND category.classification_key = ?
                      AND l.rating >= ? AND l.rating < ? AND f.family_key IS NOT NULL)
                """, Boolean.class, tactic, tactic, tactic, bands.getFirst().low(), bands.getLast().high()));
    }

    /** The rating bands of the feature's range, lowest first; there is always at least one. */
    private List<Band> bands() {
        return PuzzleLibraryFilter.bands(FeatureRanges.current(jdbc, PuzzleFeature.TACTIC_PATTERNS));
    }

    @Override
    public List<Size> sizes() {
        Map<Integer, Band> bands = new HashMap<>();
        bands().forEach(band -> bands.put(band.low(), band));
        return jdbc.query("""
                SELECT motif, first_choice, second_choice, band, puzzle_count FROM training_tactic_size
                ORDER BY motif, first_choice, second_choice, band
                """, (row, number) -> new Size(row.getString(1), row.getString(2),
                        row.getString(3).isEmpty() ? null : row.getString(3), bands.get(row.getInt(4)), row.getInt(5)))
                .stream().filter(size -> size.band() != null).toList();
    }

    @Override
    public List<TacticSetPicker.Candidate> candidates(String accountId, Choice choice) {
        return jdbc.query("""
                SELECT m.puzzle_id, m.pieces, m.plies, m.rating, COALESCE(had.attempt, 0)
                FROM training_tactic_member m
                LEFT JOIN (
                    SELECT puzzle_id, MAX(id) AS attempt FROM training_puzzle_attempt
                    WHERE account_id = ? GROUP BY puzzle_id) had ON had.puzzle_id = m.puzzle_id
                WHERE m.motif = ? AND (? = %d OR m.band = ?)
                  AND (? = '' OR m.first_choice = ?) AND (? = '' OR m.second_choice = ?)
                  AND m.puzzle_id NOT IN (
                      SELECT s.puzzle_id FROM training_puzzle_performance s
                      WHERE s.account_id = ? AND s.list = 'mastered')
                """.formatted(ALL_RATINGS), (row, number) -> new TacticSetPicker.Candidate(
                        row.getLong(1), row.getInt(2), row.getInt(3), row.getInt(4), row.getLong(5)),
                accountId, choice.tactic(), band(choice), band(choice), text(choice.first()), text(choice.first()),
                text(choice.second()), text(choice.second()), accountId);
    }

    @Override
    public Optional<SetState> set(String accountId, Choice choice) {
        return jdbc.query("""
                SELECT s.number, COUNT(i.position), COUNT(i.attempt_id), COALESCE(SUM(
                    a.status = 'completed' AND a.wrong_moves = 0 AND a.hint_used = 0 AND a.revealed = 0), 0)
                FROM training_tactic_set s
                JOIN training_tactic_set_item i ON i.set_id = s.id
                LEFT JOIN training_puzzle_attempt a ON a.id = i.attempt_id
                WHERE s.id = (SELECT id FROM training_tactic_set WHERE %s)
                GROUP BY s.id
                """.formatted(OF_CHOICE), (row, number) -> new SetState(
                        row.getInt(1), row.getInt(2), row.getInt(3), row.getInt(4)),
                key(accountId, choice)).stream().findFirst();
    }

    @Transactional
    @Override
    public void replaceSet(String accountId, Choice choice, List<Long> puzzleIds, long nowMillis) {
        Long id = jdbc.queryForObject("""
                INSERT INTO training_tactic_set (
                    account_id, motif, first_choice, second_choice, band, play_order, number, created_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                ON CONFLICT (account_id, motif, first_choice, second_choice, band, play_order) DO UPDATE SET
                    number = number + 1, created_at_ms = excluded.created_at_ms
                RETURNING id
                """, Long.class, accountId, choice.tactic(), text(choice.first()), text(choice.second()),
                band(choice), choice.order().key(), nowMillis);
        jdbc.update("DELETE FROM training_tactic_set_item WHERE set_id = ?", id);
        List<Object[]> items = new ArrayList<>();
        for (Long puzzleId : puzzleIds) {
            items.add(new Object[] {id, items.size() + 1, puzzleId});
        }
        jdbc.batchUpdate("INSERT INTO training_tactic_set_item (set_id, position, puzzle_id) VALUES (?, ?, ?)", items);
    }

    @Override
    public Optional<Item> nextItem(String accountId, Choice choice) {
        return jdbc.query("""
                SELECT set_id, position, puzzle_id FROM training_tactic_set_item
                WHERE set_id = (SELECT id FROM training_tactic_set WHERE %s) AND attempt_id IS NULL
                ORDER BY position LIMIT 1
                """.formatted(OF_CHOICE), (row, number) -> new Item(row.getLong(1), row.getInt(2), row.getLong(3)),
                key(accountId, choice)).stream().findFirst();
    }

    @Override
    public void started(Item item, long attemptId) {
        jdbc.update("""
                UPDATE training_tactic_set_item SET attempt_id = ?
                WHERE set_id = ? AND position = ? AND puzzle_id = ?
                """, attemptId, item.setId(), item.position(), item.puzzleId());
    }

    @Override
    public void remove(Item item) {
        jdbc.update("DELETE FROM training_tactic_set_item WHERE set_id = ? AND position = ? AND puzzle_id = ?",
                item.setId(), item.position(), item.puzzleId());
    }

    private static Object[] key(String accountId, Choice choice) {
        return new Object[] {accountId, choice.tactic(), text(choice.first()), text(choice.second()), band(choice),
                choice.order().key()};
    }

    private static int band(Choice choice) {
        return choice.band() == null ? ALL_RATINGS : choice.band().low();
    }

    private static String text(@Nullable String choice) {
        return choice == null ? "" : choice;
    }
}
