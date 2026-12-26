package com.chesstweek.puzzles.infrastructure;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.puzzles.api.OpeningsPuzzles.NextOutcome;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.application.OpeningsPuzzleStore;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Openings Puzzles over the built-in Puzzles, re-tagged and re-rated per test: the London tags with
 * White to move and the Caro-Kann tags with Black to move, the Opening and Middlegame phases (no
 * Endgame), the rating range and quality gates, every Caro-Kann variation as a card however small,
 * the "Other Caro-Kann lines" card, easiest first, the done and solved-clean
 * percentages, restart, Mastered Puzzles kept, refusals, and the index state.
 */
class OpeningsPuzzlesTest {

    private static final String OWNER = "owner-id";
    private static final String LONDON = "Queens_Pawn_Game_London_System";
    private static final String ADVANCE = "Caro-Kann_Defense_Advance_Variation";
    private static final String EXCHANGE = "Caro-Kann_Defense_Exchange_Variation";
    private static final String OTHER = OpeningsPuzzles.CARO_KANN_OTHER;

    @TempDir
    Path directory;

    @Test
    void indexesOnlyTheOwnersSideInRangeWithTheGatesAndAPhase() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);

            assertThat(members(jdbc, LONDON, "opening")).containsExactly(fixture.white(1), fixture.white(0));
            assertThat(members(jdbc, LONDON, "middlegame")).containsExactly(fixture.white(2));
            assertThat(members(jdbc, ADVANCE, "opening")).containsExactly(fixture.black(0));
            assertThat(members(jdbc, ADVANCE, "middlegame")).containsExactly(fixture.black(1));
            assertThat(members(jdbc, OTHER, "middlegame")).containsExactly(fixture.black(2));
            // A variation with a single Puzzle is still a card of its own.
            assertThat(members(jdbc, EXCHANGE, "opening")).containsExactly(fixture.black(3));
            // Endgame Puzzles are not indexed.
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_openings_puzzle_member", Integer.class))
                    .isEqualTo(7);
        }
    }

    @Test
    void listsBothOpeningsWithTheirVariationsNamesAndStartingLines() {
        try (var application = start()) {
            fixture(application);
            OpeningsPuzzles puzzles = application.getBean(OpeningsPuzzles.class);

            OpeningsPuzzles.Overview overview = puzzles.overview(OWNER);
            assertThat(overview.low()).isEqualTo(1600);
            assertThat(overview.high()).isEqualTo(2000);
            assertThat(overview.openings()).extracting(OpeningsPuzzles.OpeningEntry::opening)
                    .containsExactly(OpeningsPuzzles.Opening.LONDON, OpeningsPuzzles.Opening.CARO_KANN);
            OpeningsPuzzles.OpeningEntry london = overview.openings().getFirst();
            assertThat(london.variations()).extracting(OpeningsPuzzles.Variation::name).containsExactly(
                    "Queen's Pawn Game: London System",
                    "Queen's Pawn Game: Accelerated London System",
                    "Indian Defense: London System",
                    "Indian Defense: Accelerated London System",
                    "London System");
            assertThat(london.variations().getFirst().packages())
                    .extracting(OpeningsPuzzles.PackageEntry::puzzles).containsExactly(2, 1);
            assertThat(london.variations().get(1).puzzles()).isZero();
            OpeningsPuzzles.OpeningEntry caroKann = overview.openings().get(1);
            // Largest first, Other last.
            assertThat(caroKann.variations()).extracting(OpeningsPuzzles.Variation::key)
                    .containsExactly(ADVANCE, EXCHANGE, OTHER);
            assertThat(caroKann.variations()).extracting(OpeningsPuzzles.Variation::name).containsExactly(
                    "Caro-Kann Defense: Advance Variation", "Caro-Kann Defense: Exchange Variation",
                    "Other Caro-Kann lines");

            assertThat(puzzles.variation(OWNER, LONDON).orElseThrow().startingLine())
                    .containsExactly("d2d4", "d7d5", "g1f3", "g8f6", "c1f4");
            assertThat(puzzles.variation(OWNER, "Queens_Pawn_Game_Accelerated_London_System").orElseThrow().startingLine())
                    .containsExactly("d2d4", "d7d5", "c1f4");
            // The London System card is the table's own "London System" position.
            assertThat(puzzles.variation(OWNER, "London_System").orElseThrow().startingLine())
                    .containsExactly("d2d4", "g8f6", "g1f3", "g7g6", "c1f4");
            assertThat(puzzles.variation(OWNER, ADVANCE).orElseThrow().startingLine())
                    .containsExactly("e2e4", "c7c6", "d2d4", "d7d5", "e4e5");
            OpeningsPuzzles.VariationDetail other = puzzles.variation(OWNER, OTHER).orElseThrow();
            assertThat(other.opening()).isEqualTo(OpeningsPuzzles.Opening.CARO_KANN);
            assertThat(other.startingLine()).containsExactly("e2e4", "c7c6");

            assertThat(puzzles.variation(OWNER, EXCHANGE).orElseThrow().startingLine())
                    .containsExactly("e2e4", "c7c6", "d2d4", "d7d5", "e4d5");
            // Variations without Puzzles and other openings are no cards.
            assertThat(puzzles.variation(OWNER, "Caro-Kann_Defense_Panov_Attack")).isEmpty();
            assertThat(puzzles.variation(OWNER, "Sicilian_Defense")).isEmpty();
            assertThat(puzzles.variation(OWNER, "bad key")).isEmpty();
        }
    }

    @Test
    void aPackageRunsEasiestFirstAndCountsDoneAndSolvedClean() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            OpeningsPuzzles puzzles = application.getBean(OpeningsPuzzles.class);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);

            OpeningsPuzzles.Next first = puzzles.next(OWNER, LONDON, Phase.OPENING);
            assertThat(first.outcome()).isEqualTo(NextOutcome.STARTED);
            assertThat(first.attempt().puzzleId()).isEqualTo(fixture.white(1));
            assertThat(first.position()).isEqualTo(1);
            assertThat(first.entry().done()).isZero();
            // An unfinished Puzzle is not done, so it comes again.
            OpeningsPuzzles.Next again = puzzles.next(OWNER, LONDON, Phase.OPENING);
            assertThat(again.attempt().puzzleId()).isEqualTo(fixture.white(1));

            training.reveal(OWNER, again.attempt().attemptId());
            OpeningsPuzzles.Next second = puzzles.next(OWNER, LONDON, Phase.OPENING);
            assertThat(second.attempt().puzzleId()).isEqualTo(fixture.white(0));
            assertThat(second.position()).isEqualTo(2);
            assertThat(second.entry()).isEqualTo(new OpeningsPuzzles.PackageEntry(Phase.OPENING, 2, 1, 0));
            solve(jdbc, training, second.attempt());

            assertThat(puzzles.next(OWNER, LONDON, Phase.OPENING).outcome()).isEqualTo(NextOutcome.COMPLETE);
            OpeningsPuzzles.Variation london = puzzles.variation(OWNER, LONDON).orElseThrow().variation();
            OpeningsPuzzles.PackageEntry opening = london.packages().getFirst();
            assertThat(opening.percentDone()).isEqualTo(100);
            assertThat(opening.percentSolvedClean()).isEqualTo(50);
            // The variation averages its non-empty packages; the opening counts all its Puzzles.
            assertThat(london.percentDone()).isEqualTo(50);
            assertThat(puzzles.overview(OWNER).openings().getFirst().percentDone()).isEqualTo(66);
            assertThat(puzzles.overview("someone-else").openings().getFirst().percentDone()).isZero();

            // A first result is kept: a hint then a solve is done, not clean.
            OpeningsPuzzles.Next middlegame = puzzles.next(OWNER, LONDON, Phase.MIDDLEGAME);
            training.hint(OWNER, middlegame.attempt().attemptId());
            solve(jdbc, training, middlegame.attempt());
            assertThat(puzzles.variation(OWNER, LONDON).orElseThrow().variation().packages().get(1))
                    .isEqualTo(new OpeningsPuzzles.PackageEntry(Phase.MIDDLEGAME, 1, 1, 0));
            assertThat(application.getBean(JdbcOpeningsPuzzleStore.class).firstResults(OWNER))
                    .extracting(OpeningsPuzzleStore.FirstResult::result)
                    .containsExactlyInAnyOrder("failed", "clean", "helped");

            assertThat(puzzles.restart(OWNER, LONDON, Phase.OPENING)).isTrue();
            assertThat(puzzles.variation(OWNER, LONDON).orElseThrow().variation().packages().getFirst().done()).isZero();
            assertThat(puzzles.variation(OWNER, LONDON).orElseThrow().variation().packages().get(1).done()).isEqualTo(1);
            assertThat(puzzles.next(OWNER, LONDON, Phase.OPENING).attempt().puzzleId()).isEqualTo(fixture.white(1));

            // The attempts are ordinary Puzzle attempts in the Training Lists.
            assertThat(training.performance(OWNER, fixture.white(1))).isPresent();
        }
    }

    @Test
    void masteredPuzzlesAreKeptAndRemovedPuzzlesArePassedOver() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("""
                    INSERT INTO training_puzzle_performance (
                        account_id, puzzle_id, list, successes, strikes, classified_at_ms, updated_at_ms
                    ) VALUES (?, ?, 'mastered', 0, 0, 0, 0)
                    """, OWNER, fixture.black(0));
            OpeningsPuzzles puzzles = application.getBean(OpeningsPuzzles.class);

            assertThat(puzzles.next(OWNER, ADVANCE, Phase.OPENING).attempt().puzzleId()).isEqualTo(fixture.black(0));

            jdbc.update("DELETE FROM training_puzzle_current WHERE puzzle_id = ?", fixture.white(1));
            assertThat(puzzles.next(OWNER, LONDON, Phase.OPENING).attempt().puzzleId()).isEqualTo(fixture.white(0));
        }
    }

    @Test
    void refusesVariationsOutsideTheCatalogue() {
        try (var application = start()) {
            fixture(application);
            OpeningsPuzzles puzzles = application.getBean(OpeningsPuzzles.class);

            assertThat(puzzles.next(OWNER, "Caro-Kann_Defense_Panov_Attack", Phase.OPENING).outcome())
                    .isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(puzzles.next(OWNER, "Sicilian_Defense", Phase.OPENING).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(puzzles.next(OWNER, "x'; DROP TABLE x", Phase.OPENING).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(puzzles.next(OWNER, LONDON, null).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(puzzles.restart(OWNER, "Caro-Kann_Defense_Panov_Attack", Phase.OPENING)).isFalse();
            // An empty package of a catalogued variation is complete at once.
            assertThat(puzzles.next(OWNER, EXCHANGE, Phase.MIDDLEGAME).outcome()).isEqualTo(NextOutcome.COMPLETE);
        }
    }

    @Test
    void overlappingStartsNeverLoseAResult() {
        try (var application = start()) {
            Fixture fixture = fixture(application);
            OpeningsPuzzles puzzles = application.getBean(OpeningsPuzzles.class);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            JdbcOpeningsPuzzleStore store = application.getBean(JdbcOpeningsPuzzleStore.class);

            // Two starts of the same Puzzle, the first link written last (as when two requests overlap).
            OpeningsPuzzles.Next first = puzzles.next(OWNER, LONDON, Phase.OPENING);
            OpeningsPuzzles.Next second = puzzles.next(OWNER, LONDON, Phase.OPENING);
            assertThat(second.attempt().puzzleId()).isEqualTo(first.attempt().puzzleId());
            store.started(OWNER, LONDON, Phase.OPENING, fixture.white(1), first.attempt().attemptId());

            training.reveal(OWNER, second.attempt().attemptId());
            assertThat(store.firstResults(OWNER)).containsExactly(
                    new OpeningsPuzzleStore.FirstResult(LONDON, Phase.OPENING, fixture.white(1), "failed"));
            assertThat(puzzles.next(OWNER, LONDON, Phase.OPENING).attempt().puzzleId()).isEqualTo(fixture.white(0));
            // Another account's attempts never count.
            assertThat(store.firstResults("someone-else")).isEmpty();
        }
    }

    @Test
    void theIndexIsRebuiltWhenItsRulesOrCatalogueChange() {
        try (var application = start()) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            // The first start built it.
            assertThat(application.getBean(JdbcOpeningsPuzzleStore.class).current()).isTrue();
            JdbcOpeningsPuzzleStore store = new JdbcOpeningsPuzzleStore(
                    jdbc, Clock.fixed(Instant.ofEpochMilli(5), ZoneOffset.UTC));

            jdbc.update("UPDATE training_openings_puzzle_index_state SET low_rating = 1500");
            assertThat(store.current()).isFalse();
            store.rebuild();
            assertThat(store.current()).isTrue();
            assertThat(jdbc.queryForObject("SELECT built_at_ms FROM training_openings_puzzle_index_state", Long.class))
                    .isEqualTo(5);

            jdbc.update("UPDATE training_openings_puzzle_index_state SET catalogue = 'an older catalogue'");
            assertThat(store.current()).isFalse();
        }
    }

    /** Plays the rest of the attempt's solution, owner moves only; the server plays the replies. */
    private static void solve(JdbcTemplate jdbc, PuzzleTraining training, PuzzleTraining.Attempt attempt) {
        List<String> solution = List.of(jdbc.queryForObject(
                "SELECT solution_uci FROM training_puzzle WHERE id = ?", String.class, attempt.puzzleId()).split(" "));
        PuzzleTraining.MoveOutcome outcome = null;
        for (int index = 0; index < solution.size(); index += 2) {
            outcome = training.move(OWNER, attempt.attemptId(), solution.get(index)).outcome();
        }
        assertThat(outcome).isEqualTo(PuzzleTraining.MoveOutcome.SOLVED);
    }

    private static List<Long> members(JdbcTemplate jdbc, String key, String phase) {
        return jdbc.queryForList("""
                SELECT puzzle_id FROM training_openings_puzzle_member
                WHERE variation_key = ? AND phase = ? ORDER BY rating, puzzle_id
                """, Long.class, key, phase);
    }

    /** The built-in Puzzles with White to move ({@code white}) and with Black to move ({@code black}). */
    private record Fixture(List<Long> whites, List<Long> blacks) {

        long white(int index) {
            return whites.get(index);
        }

        long black(int index) {
            return blacks.get(index);
        }
    }

    /**
     * White to move: 0 London Opening 1700, 1 London Opening 1650, 2 London Middlegame 1800, 3 London
     * Opening 2000 (above the range), 4 London Opening 1700 failing a gate. Black to move: 0 Advance
     * Opening 1600, 1 Advance Middlegame 1900, 2 Other_variations Middlegame 1700, 3 Exchange Opening
     * 1750, 4 London Opening 1700 (the wrong side), 5 Advance Opening 1599 (below), 6 Advance Endgame.
     */
    private static Fixture fixture(ConfigurableApplicationContext application) {
        JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
        String side = "substr(p.position_fen, instr(p.position_fen, ' ') + 1, 1)";
        List<Long> whites = jdbc.queryForList("SELECT c.puzzle_id FROM training_puzzle_current c "
                + "JOIN training_puzzle p ON p.id = c.puzzle_id WHERE " + side + " = 'w' ORDER BY c.puzzle_id", Long.class);
        List<Long> blacks = jdbc.queryForList("SELECT c.puzzle_id FROM training_puzzle_current c "
                + "JOIN training_puzzle p ON p.id = c.puzzle_id WHERE " + side + " = 'b' ORDER BY c.puzzle_id", Long.class);
        assertThat(whites).hasSizeGreaterThanOrEqualTo(5);
        assertThat(blacks).hasSizeGreaterThanOrEqualTo(7);
        jdbc.update("DELETE FROM training_puzzle_category_member");
        jdbc.update("UPDATE training_puzzle_current SET popularity = 0, source_opening_tags = ''");
        puzzle(jdbc, whites.get(0), LONDON, "opening", 1700, true);
        puzzle(jdbc, whites.get(1), LONDON, "opening", 1650, true);
        puzzle(jdbc, whites.get(2), LONDON, "middlegame", 1800, true);
        puzzle(jdbc, whites.get(3), LONDON, "opening", 2000, true);
        puzzle(jdbc, whites.get(4), LONDON, "opening", 1700, false);
        puzzle(jdbc, blacks.get(0), ADVANCE, "opening", 1600, true);
        puzzle(jdbc, blacks.get(1), ADVANCE, "middlegame", 1900, true);
        puzzle(jdbc, blacks.get(2), OTHER, "middlegame", 1700, true);
        puzzle(jdbc, blacks.get(3), EXCHANGE, "opening", 1750, true);
        puzzle(jdbc, blacks.get(4), LONDON, "opening", 1700, true);
        puzzle(jdbc, blacks.get(5), ADVANCE, "opening", 1599, true);
        puzzle(jdbc, blacks.get(6), ADVANCE, "endgame", 1700, true);
        StoredLibraryFilter.save(application.getBean(JdbcTemplate.class), new PuzzleLibraryFilter(1600, 2000, 90, 80, 200));
        application.getBean(PuzzleCategoryIndex.class).refreshCounts();
        return new Fixture(whites, blacks);
    }

    private static void puzzle(JdbcTemplate jdbc, long puzzleId, String tag, String phase, int rating, boolean gated) {
        String family = tag.startsWith("Caro-Kann") ? "Caro-Kann_Defense"
                : tag.startsWith("Queens_Pawn_Game") ? "Queens_Pawn_Game" : tag;
        jdbc.update("""
                UPDATE training_puzzle_current
                SET rating = ?, rating_deviation = 80, popularity = ?, play_count = 500, source_opening_tags = ?
                WHERE puzzle_id = ?
                """, rating, gated ? 90 : 50, family.equals(tag) ? tag : family + " " + tag, puzzleId);
        jdbc.update("""
                INSERT INTO training_puzzle_category_member (category_id, puzzle_id)
                SELECT id, ? FROM training_puzzle_category WHERE kind = 'theme' AND classification_key = ?
                """, puzzleId, phase);
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
