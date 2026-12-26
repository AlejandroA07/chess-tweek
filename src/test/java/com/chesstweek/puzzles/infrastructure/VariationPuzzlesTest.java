package com.chesstweek.puzzles.infrastructure;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles.NextOutcome;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.api.VariationPuzzles;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Variation packages over the built-in Puzzles, re-tagged and re-rated per test: the rating range
 * and quality gates, the variation never falling back to its family, hardest first, resume and restart, the Mastered skip,
 * and that attempts are ordinary Puzzle attempts.
 */
class VariationPuzzlesTest {

    private static final String OWNER = "owner-id";
    private static final String ADVANCE = "Caro-Kann Defense: Advance Variation, Short Variation";

    @TempDir
    Path directory;

    @Test
    void namesOpeningsAsLichessTagsThem() {
        assertThat(VariationPuzzles.tagKey("Caro-Kann Defense: Advance Variation")).isEqualTo("Caro-Kann_Defense_Advance_Variation");
        assertThat(VariationPuzzles.tagKey("Queen's Gambit Declined")).isEqualTo("Queens_Gambit_Declined");
        assertThat(VariationPuzzles.tagKey("Réti Opening")).isEqualTo("Reti_Opening");
    }

    @Test
    void packagesHoldGatedPuzzlesOfTheVariationInRangeAndPreferTheVariation() {
        try (var application = start()) {
            fixture(application);
            VariationPuzzles puzzles = application.getBean(VariationPuzzles.class);

            VariationPuzzles.Packages packages = puzzles.packages(OWNER, ADVANCE).orElseThrow();

            assertThat(packages.source().kind()).isEqualTo(VariationPuzzles.Kind.VARIATION);
            assertThat(packages.source().key()).isEqualTo("Caro-Kann_Defense_Advance_Variation");
            assertThat(packages.source().name()).isNotBlank();
            assertThat(packages.packages()).extracting(VariationPuzzles.PackageEntry::phase)
                    .containsExactly(Phase.OPENING, Phase.MIDDLEGAME);
            // Opening: 2100, 1950, 1950 qualify; 2250 is above, 1700 below, and one fails a gate.
            assertThat(packages.packages()).extracting(VariationPuzzles.PackageEntry::puzzles).containsExactly(3, 1);

            // A variation without puzzles keeps its own empty packages; it never falls back to the family.
            VariationPuzzles.Packages panov = puzzles.packages(OWNER, "Caro-Kann Defense: Panov Attack").orElseThrow();
            assertThat(panov.source().kind()).isEqualTo(VariationPuzzles.Kind.VARIATION);
            assertThat(panov.source().key()).isEqualTo("Caro-Kann_Defense_Panov_Attack");
            assertThat(panov.packages()).extracting(VariationPuzzles.PackageEntry::puzzles).containsExactly(0, 0);
            // A variation Lichess does not tag has no packages, although its family has puzzles.
            assertThat(puzzles.packages(OWNER, "Caro-Kann Defense: Rare Line, Sub-line")).isEmpty();

            // The family itself uses the family's puzzles.
            VariationPuzzles.Packages family = puzzles.packages(OWNER, "Caro-Kann Defense").orElseThrow();
            assertThat(family.source().kind()).isEqualTo(VariationPuzzles.Kind.FAMILY);
            assertThat(family.packages()).extracting(VariationPuzzles.PackageEntry::puzzles).containsExactly(3, 1);

            // A name with a comma but no variation level uses the family before the comma.
            assertThat(puzzles.packages(OWNER, "Caro-Kann Defense, with something").orElseThrow().source().kind())
                    .isEqualTo(VariationPuzzles.Kind.FAMILY);
            assertThat(puzzles.packages(OWNER, "No Such Opening")).isEmpty();
            assertThat(puzzles.packages(OWNER, " ")).isEmpty();
        }
    }

    @Test
    void aPackageKeepsOnlyItsHardestPuzzlesUpToTheCap() {
        try (var application = start()) {
            List<Long> ids = fixture(application);
            assertThat(VariationPuzzles.MAX_PUZZLES).isEqualTo(1000);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);

            application.getBean(PuzzleCategoryIndex.class).trimVariationPackages(2);

            // Opening had 2100, 1950 (id 3), and 1950 (id 2); the cap of 2 keeps the hardest two.
            assertThat(jdbc.queryForList(
                    "SELECT DISTINCT puzzle_id FROM training_puzzle_variation_member WHERE phase = 'opening' ORDER BY puzzle_id",
                    Long.class)).containsExactly(ids.get(1), ids.get(3));
            // Each package is capped on its own: the single Middlegame Puzzle stays.
            assertThat(jdbc.queryForList(
                    "SELECT DISTINCT puzzle_id FROM training_puzzle_variation_member WHERE phase = 'middlegame'",
                    Long.class)).containsExactly(ids.get(6));
        }
    }

    @Test
    void aPackageRunsHardestFirstResumesAndRestarts() {
        try (var application = start()) {
            List<Long> ids = fixture(application);
            VariationPuzzles puzzles = application.getBean(VariationPuzzles.class);
            VariationPuzzles.Source source = puzzles.packages(OWNER, ADVANCE).orElseThrow().source();

            VariationPuzzles.Next first = puzzles.next(OWNER, source, Phase.OPENING);
            assertThat(first.outcome()).isEqualTo(NextOutcome.STARTED);
            assertThat(first.attempt().puzzleId()).isEqualTo(ids.get(1));
            assertThat(first.progress()).isEqualTo(new VariationPuzzles.Progress(1, 2100));
            // Equal ratings run from the higher Puzzle ID down.
            assertThat(puzzles.next(OWNER, source, Phase.OPENING).attempt().puzzleId()).isEqualTo(ids.get(3));
            assertThat(puzzles.next("someone-else", source, Phase.OPENING).attempt().puzzleId()).isEqualTo(ids.get(1));
            assertThat(puzzles.packages(OWNER, ADVANCE).orElseThrow().packages().getFirst().progress())
                    .isEqualTo(new VariationPuzzles.Progress(2, 1950));

            assertThat(puzzles.next(OWNER, source, Phase.OPENING).attempt().puzzleId()).isEqualTo(ids.get(2));
            assertThat(puzzles.next(OWNER, source, Phase.OPENING).outcome()).isEqualTo(NextOutcome.COMPLETE);

            assertThat(puzzles.restart(OWNER, source, Phase.OPENING)).isTrue();
            assertThat(puzzles.next(OWNER, source, Phase.OPENING).attempt().puzzleId()).isEqualTo(ids.get(1));
            assertThat(puzzles.next(OWNER, source, Phase.MIDDLEGAME).attempt().puzzleId()).isEqualTo(ids.get(6));
            assertThat(puzzles.next(OWNER, new VariationPuzzles.Source(VariationPuzzles.Kind.VARIATION, "Nope", null),
                    Phase.OPENING).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
        }
    }

    @Test
    void masteredPuzzlesAreSkippedAndAttemptsCountInTheTrainingLists() {
        try (var application = start()) {
            List<Long> ids = fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("""
                    INSERT INTO training_puzzle_performance (
                        account_id, puzzle_id, list, successes, strikes, classified_at_ms, updated_at_ms
                    ) VALUES (?, ?, 'mastered', 0, 0, 0, 0)
                    """, OWNER, ids.get(1));
            VariationPuzzles puzzles = application.getBean(VariationPuzzles.class);
            VariationPuzzles.Source source = puzzles.packages(OWNER, ADVANCE).orElseThrow().source();

            VariationPuzzles.Next next = puzzles.next(OWNER, source, Phase.OPENING);
            assertThat(next.attempt().puzzleId()).isEqualTo(ids.get(3));
            assertThat(next.progress()).isEqualTo(new VariationPuzzles.Progress(2, 1950));

            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            PuzzleTraining.Attempt attempt = next.attempt();
            training.reveal(OWNER, attempt.attemptId());
            assertThat(jdbc.queryForObject(
                    "SELECT list FROM training_puzzle_performance WHERE account_id = ? AND puzzle_id = ?",
                    String.class, OWNER, ids.get(3))).isNotEqualTo("new");
        }
    }

    /**
     * Seven built-in Puzzles, all tagged Caro-Kann Defense and its Advance Variation: 0 Opening 2250
     * (above the range), 1 Opening 2100, 2 Opening 1950, 3 Opening 1950, 4 Opening 1700 (below),
     * 5 Opening 2000 failing a gate, and 6 Middlegame 1900.
     */
    private static List<Long> fixture(ConfigurableApplicationContext application) {
        JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
        List<Long> ids = new ArrayList<>(jdbc.queryForList(
                "SELECT puzzle_id FROM training_puzzle_current ORDER BY puzzle_id LIMIT 7", Long.class));
        jdbc.update("DELETE FROM training_puzzle_category_member");
        jdbc.update("UPDATE training_puzzle_current SET popularity = 0");
        ensureCategory(jdbc, "opening_family", "Caro-Kann_Defense", null, "Caro-Kann Defense");
        ensureCategory(jdbc, "opening_variation", "Caro-Kann_Defense_Advance_Variation", "Caro-Kann_Defense",
                "Caro-Kann Defense: Advance Variation");
        ensureCategory(jdbc, "opening_variation", "Caro-Kann_Defense_Panov_Attack", "Caro-Kann_Defense",
                "Caro-Kann Defense: Panov Attack");
        int[] ratings = {2250, 2100, 1950, 1950, 1700, 2000, 1900};
        for (int index = 0; index < ids.size(); index++) {
            boolean gated = index != 5;
            jdbc.update("""
                    UPDATE training_puzzle_current
                    SET rating = ?, rating_deviation = 80, popularity = ?, play_count = 500,
                        source_opening_tags = 'Caro-Kann_Defense Caro-Kann_Defense_Advance_Variation'
                    WHERE puzzle_id = ?
                    """, ratings[index], gated ? 90 : 50, ids.get(index));
            member(jdbc, ids.get(index), "theme", index == 6 ? "middlegame" : "opening");
            member(jdbc, ids.get(index), "opening_family", "Caro-Kann_Defense");
            member(jdbc, ids.get(index), "opening_variation", "Caro-Kann_Defense_Advance_Variation");
        }
        StoredLibraryFilter.save(application.getBean(JdbcTemplate.class), new PuzzleLibraryFilter(1800, 2200, 90, 80, 200));
        application.getBean(PuzzleCategoryIndex.class).refreshCounts();
        return ids;
    }

    private static void ensureCategory(JdbcTemplate jdbc, String kind, String key, String parent, String name) {
        jdbc.update("""
                INSERT OR IGNORE INTO training_puzzle_classification
                    (kind, classification_key, parent_key, display_name, group_name, drill_oriented)
                VALUES (?, ?, ?, ?, 'Openings', 0)
                """, kind, key, parent, name);
        jdbc.update("INSERT OR IGNORE INTO training_puzzle_category (kind, classification_key) VALUES (?, ?)", kind, key);
    }

    private static void member(JdbcTemplate jdbc, long puzzleId, String kind, String key) {
        jdbc.update("""
                INSERT INTO training_puzzle_category_member (category_id, puzzle_id)
                SELECT id, ? FROM training_puzzle_category WHERE kind = ? AND classification_key = ?
                """, puzzleId, kind, key);
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
