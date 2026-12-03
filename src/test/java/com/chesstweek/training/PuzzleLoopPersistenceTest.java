package com.chesstweek.training;

import java.nio.file.Path;
import java.time.Instant;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.training.PuzzleLoop.CommitOutcome;
import com.chesstweek.training.PuzzleLoop.Exercise;
import com.chesstweek.training.PuzzleLoop.Feedback;
import com.chesstweek.training.PuzzleLoop.NextOutcome;
import com.chesstweek.training.PuzzleLoop.RatingRange;
import com.chesstweek.training.PuzzleLoop.Source;
import com.chesstweek.training.PuzzleLoopPositions.Kind;
import com.chesstweek.training.PuzzleLoopPositions.NewGamePosition;
import com.chesstweek.training.ThinkingPractice.Answer;
import com.chesstweek.training.ThinkingPractice.ExerciseKind;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.MoveResult;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.Step;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.notation.NotationType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PuzzleLoopPersistenceTest {

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";
    private static final Instant PLAYED = Instant.parse("2026-11-20T18:30:00Z");
    /** No library Puzzle is rated this high, so only game positions can be drawn. */
    private static final RatingRange NO_LIBRARY = new RatingRange(3200, 3300);
    private static final RatingRange WHOLE_LIBRARY = new RatingRange(400, 3300);

    /** 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6: White erred at 4.d3; Ng5 d5 exd5 was best. */
    private static final NewGamePosition OWN_PUZZLE_POSITION = position("italian1", Kind.OWN_PUZZLE, "mistake",
            List.of("e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6"),
            List.of("f3g5", "d2d4"), List.of("f3g5", "d7d5", "e4d5", "c6a5"));
    /** 1.d4 d5 2.c4 e6: an ordinary move for White. */
    private static final NewGamePosition ORDINARY_ONE = position("qgdgame1", Kind.ORDINARY, "none",
            List.of("d2d4", "d7d5", "c2c4", "e7e6"),
            List.of("b1c3", "g1f3"), List.of("b1c3", "g8f6", "c1g5"));
    /** 1.d4 d5: another ordinary move for White. */
    private static final NewGamePosition ORDINARY_TWO = position("qgdgame2", Kind.ORDINARY, "none",
            List.of("d2d4", "d7d5"),
            List.of("c2c4", "g1f3"), List.of("c2c4", "e7e6"));

    @TempDir
    Path directory;

    @Test
    void collectsValidGamePositionsOnceAndSkipsInvalidOnes() {
        try (var application = start()) {
            PuzzleLoopPositions positions = application.getBean(PuzzleLoopPositions.class);
            NewGamePosition illegalReference = new NewGamePosition("lichess", "badgame1", 7, 11,
                    Kind.OWN_PUZZLE, "mistake", "middlegame", null, OWN_PUZZLE_POSITION.previousFen(),
                    OWN_PUZZLE_POSITION.previousMoveUci(), OWN_PUZZLE_POSITION.positionFen(), List.of("a1a8"), List.of("a1a8"),
                    PLAYED);
            NewGamePosition wrongLastMove = new NewGamePosition("lichess", "badgame2", 7, 11,
                    Kind.OWN_PUZZLE, "mistake", "middlegame", null, OWN_PUZZLE_POSITION.previousFen(),
                    "d7d6", OWN_PUZZLE_POSITION.positionFen(), OWN_PUZZLE_POSITION.acceptedMoves(),
                    OWN_PUZZLE_POSITION.referenceLine(), PLAYED);
            NewGamePosition mislabelled = new NewGamePosition("lichess", "badgame3", 7, 11,
                    Kind.ORDINARY, "mistake", "middlegame", null, OWN_PUZZLE_POSITION.previousFen(),
                    OWN_PUZZLE_POSITION.previousMoveUci(), OWN_PUZZLE_POSITION.positionFen(), OWN_PUZZLE_POSITION.acceptedMoves(),
                    OWN_PUZZLE_POSITION.referenceLine(), PLAYED);
            NewGamePosition referenceNotAccepted = new NewGamePosition("lichess", "badgame4", 7, 11,
                    Kind.OWN_PUZZLE, "mistake", "middlegame", null, OWN_PUZZLE_POSITION.previousFen(),
                    OWN_PUZZLE_POSITION.previousMoveUci(), OWN_PUZZLE_POSITION.positionFen(), List.of("d2d4"),
                    OWN_PUZZLE_POSITION.referenceLine(), PLAYED);

            assertThat(positions.collect(OWNER, List.of(OWN_PUZZLE_POSITION, ORDINARY_ONE, illegalReference,
                    wrongLastMove, mislabelled, referenceNotAccepted))).isEqualTo(2);
            assertThat(positions.collect(OWNER, List.of(OWN_PUZZLE_POSITION, ORDINARY_ONE))).isZero();
            assertThat(positions.collect(OTHER, List.of(OWN_PUZZLE_POSITION))).isEqualTo(1);
            assertThatThrownBy(() -> positions.collect("bad id!", List.of()))
                    .isInstanceOf(IllegalArgumentException.class);

            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            PuzzleLoop.Overview overview = loop.overview(OWNER);
            assertThat(overview.ownPuzzlePositions()).isEqualTo(1);
            assertThat(overview.ordinaryPositions()).isEqualTo(1);
            assertThat(overview.openExerciseId()).isNull();

            assertThat(positions.rulesVersion()).isGreaterThanOrEqualTo(0);
            positions.recordRulesVersion(7);
            assertThat(positions.rulesVersion()).isEqualTo(7);
            assertThatThrownBy(() -> positions.recordRulesVersion(0))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void anOwnPuzzleIsAnsweredDecisionByDecisionAndRevealsItsSourceOnlyAtTheEnd() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long exerciseId;
        try (var application = start(database)) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(OWN_PUZZLE_POSITION));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);

            Exercise first = started(loop.next(OWNER, NO_LIBRARY));
            exerciseId = first.exerciseId();
            assertThat(first.decisionIndex()).isZero();
            assertThat(first.lastMove()).isEqualTo("g8f6");
            assertThat(first.lastMoveSan()).isEqualTo("Nf6");
            assertThat(first.fen()).startsWith(OWN_PUZZLE_POSITION.positionFen().substring(0, 40));
            assertThat(first.orientation()).isEqualTo(ThinkingPractice.Orientation.WHITE);
            assertThat(first.kind()).isEqualTo(ExerciseKind.INDEPENDENT);
            assertThat(loop.current(OWNER)).contains(first);
            assertThat(loop.current(OTHER)).isEmpty();

            Feedback one = committed(loop.commit(OWNER, exerciseId, 0, HelpLevel.CUES, answer("d2d4")));
            assertThat(one.moveResult()).isEqualTo(MoveResult.CHECKED_ANSWER);
            assertThat(one.moveSan()).isEqualTo("d4");
            assertThat(one.acceptedMoves()).containsExactly("f3g5", "d2d4");
            assertThat(one.acceptedMovesSan()).containsExactly("Ng5", "d4");
            // The line stops at the opponent's reply, so the next decision's answer stays hidden.
            assertThat(one.referenceLine()).containsExactly("f3g5", "d7d5");
            assertThat(one.referenceLineSan()).containsExactly("Ng5", "d5");
            assertThat(one.source()).isNull();
            // The next decision follows the reference move and the opponent's reply.
            assertThat(one.next().decisionIndex()).isEqualTo(1);
            assertThat(one.next().lastMove()).isEqualTo("d7d5");
            assertThat(one.next().lastMoveSan()).isEqualTo("d5");

            // A repeated or stale decision is refused and changes nothing.
            assertThat(loop.commit(OWNER, exerciseId, 0, HelpLevel.CUES, answer("d2d4")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);
            assertThat(loop.commit(OWNER, exerciseId, 2, HelpLevel.CUES, answer("e4d5")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);
            assertThat(loop.current(OWNER)).contains(one.next());
        }

        // The open exercise survives a restart at its next decision.
        try (var restarted = start(database)) {
            PuzzleLoop loop = restarted.getBean(PuzzleLoop.class);
            assertThat(loop.current(OWNER).orElseThrow().decisionIndex()).isEqualTo(1);

            Feedback two = committed(loop.commit(OWNER, exerciseId, 1, HelpLevel.NONE, answer("c4b5")));
            assertThat(two.moveResult()).isEqualTo(MoveResult.NOT_CHECKED);
            assertThat(two.acceptedMoves()).containsExactly("e4d5");
            assertThat(two.referenceLine()).containsExactly("e4d5", "c6a5");
            assertThat(two.next()).isNull();
            assertThat(two.source()).isEqualTo(new PuzzleLoop.SourceReveal(Source.OWN_PUZZLE, "lichess",
                    "italian1", 7, "mistake", "middlegame", "Italian Game", null, null, List.of(), null));
            assertThat(loop.current(OWNER)).isEmpty();
            assertThat(loop.commit(OWNER, exerciseId, 2, HelpLevel.NONE, answer("e4d5")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);
            assertThat(loop.overview(OWNER).counts())
                    .isEqualTo(new PuzzleLoop.Counts(1, 2, 1, 0));
        }
    }

    @Test
    void deniesForeignIllegalAndMisshapenDecisions() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(ORDINARY_ONE));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            long id = started(loop.next(OWNER, NO_LIBRARY)).exerciseId();

            assertThat(loop.commit(OTHER, id, 0, HelpLevel.FULL, answer("b1c3")).outcome())
                    .isEqualTo(CommitOutcome.NOT_FOUND);
            assertThat(loop.commit(OWNER, 999_999, 0, HelpLevel.FULL, answer("b1c3")).outcome())
                    .isEqualTo(CommitOutcome.NOT_FOUND);
            assertThat(loop.commit(OWNER, id, 0, HelpLevel.FULL, answer("a1a8")).outcome())
                    .isEqualTo(CommitOutcome.ILLEGAL_MOVE);
            assertThat(loop.commit(OWNER, id, 0, null, answer("b1c3")).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(loop.commit(OWNER, id, 0, HelpLevel.FULL, new Response(
                    Map.of(Step.CHOOSE, new Answer("Nc3", false)), "b1c3", false)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(loop.commit(OWNER, id, 0, HelpLevel.FULL, new Response(
                    answers(new Answer("  ", false)), "b1c3", false)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(loop.commit(OWNER, id, 0, HelpLevel.FULL, new Response(
                    answers(new Answer("x".repeat(1001), false)), "b1c3", false)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(loop.commit(OWNER, id, 0, HelpLevel.FULL, new Response(
                    answers(new Answer("Reason.", false)), "b1c3", true)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(loop.tryAgain(OTHER, id).outcome()).isEqualTo(NextOutcome.NOT_FOUND);
            assertThat(loop.overview(OWNER).counts().committedDecisions()).isZero();

            // Not sure is a complete answer, and the reference is still shown after it.
            Feedback feedback = committed(loop.commit(OWNER, id, 0, HelpLevel.FULL,
                    new Response(answers(new Answer("", true)), null, true)));
            assertThat(feedback.moveResult()).isEqualTo(MoveResult.NOT_SURE);
            assertThat(feedback.move()).isNull();
            assertThat(feedback.acceptedMoves()).containsExactly("b1c3", "g1f3");
            assertThat(feedback.source().source()).isEqualTo(Source.ORDINARY);
            assertThat(feedback.source().label()).isEqualTo("none");
            assertThatThrownBy(() -> loop.overview("bad id!")).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void aSeenPositionIsNeverIndependentAgainAndTryAgainIsAssisted() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(ORDINARY_ONE));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);

            Exercise first = started(loop.next(OWNER, NO_LIBRARY));
            assertThat(first.kind()).isEqualTo(ExerciseKind.INDEPENDENT);
            // Leaving before committing shows nothing, so the next draw is still independent.
            Exercise again = started(loop.next(OWNER, NO_LIBRARY));
            assertThat(again.kind()).isEqualTo(ExerciseKind.INDEPENDENT);
            assertThat(loop.commit(OWNER, first.exerciseId(), 0, HelpLevel.FULL, answer("b1c3")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);

            committed(loop.commit(OWNER, again.exerciseId(), 0, HelpLevel.FULL, answer("b1c3")));
            Exercise third = started(loop.next(OWNER, NO_LIBRARY));
            assertThat(third.kind()).isEqualTo(ExerciseKind.ASSISTED);
            Exercise retry = started(loop.tryAgain(OWNER, again.exerciseId()));
            assertThat(retry.kind()).isEqualTo(ExerciseKind.ASSISTED);
            assertThat(retry.tryAgain()).isTrue();
            assertThat(retry.fen()).isEqualTo(again.fen());

            committed(loop.commit(OWNER, retry.exerciseId(), 0, HelpLevel.FULL, answer("b1c3")));
            // Only the independent checked answer counts as one; abandoned exercises are not finished.
            assertThat(loop.overview(OWNER).counts()).isEqualTo(new PuzzleLoop.Counts(2, 2, 1, 0));
        }
    }

    @Test
    void drawsDoNotRepeatAPositionWhileAnotherIsWaiting() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(ORDINARY_ONE, ORDINARY_TWO));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            List<String> drawn = new java.util.ArrayList<>();
            for (int draw = 0; draw < 6; draw++) {
                drawn.add(started(loop.next(OWNER, NO_LIBRARY)).fen());
            }
            for (int draw = 1; draw < drawn.size(); draw++) {
                assertThat(drawn.get(draw)).isNotEqualTo(drawn.get(draw - 1));
            }
            assertThat(new HashSet<>(drawn)).hasSize(2);
        }
    }

    @Test
    void aPositionDoesNotComeBackAtOnceFromAnotherSourceEither() {
        try (var application = start()) {
            // One position in each of two sources: picking a source at random must still never
            // serve the position just served.
            application.getBean(PuzzleLoopPositions.class)
                    .collect(OWNER, List.of(OWN_PUZZLE_POSITION, ORDINARY_ONE));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            String previous = null;
            for (int draw = 0; draw < 12; draw++) {
                String fen = started(loop.next(OWNER, NO_LIBRARY)).fen();
                assertThat(fen).isNotEqualTo(previous);
                previous = fen;
            }
        }
    }

    @Test
    void theOnlyPositionAvailableIsServedAgainRatherThanNothing() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(ORDINARY_ONE));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            String first = started(loop.next(OWNER, NO_LIBRARY)).fen();

            assertThat(started(loop.next(OWNER, NO_LIBRARY)).fen()).isEqualTo(first);
        }
    }

    @Test
    void theOwnComparisonIsKeptApartFromTheCheckedResult() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(ORDINARY_ONE));
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            long id = started(loop.next(OWNER, NO_LIBRARY)).exerciseId();
            Map<Step, ThinkingPractice.SelfAssessment> partly =
                    Map.of(Step.READ, ThinkingPractice.SelfAssessment.PARTLY);

            assertThat(loop.assess(OWNER, id, 0, partly))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.NOT_COMMITTED);
            committed(loop.commit(OWNER, id, 0, HelpLevel.FULL, answer("a2a3")));
            assertThat(loop.assess(OTHER, id, 0, partly))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.NOT_FOUND);
            assertThat(loop.assess(OWNER, id, 1, partly))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.NOT_COMMITTED);
            assertThat(loop.assess(OWNER, id, 0, Map.of()))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.INVALID);
            assertThat(loop.assess(OWNER, id, 0, partly))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.SAVED);

            assertThat(jdbc.queryForList(
                    "SELECT step || '/' || COALESCE(self_assessment, '-') FROM training_loop_answer"
                            + " WHERE exercise_id = ? ORDER BY step", String.class, id))
                    .containsExactly("choose/-", "read/partly", "test/-", "verify/-");
            assertThat(jdbc.queryForObject(
                    "SELECT move_result FROM training_loop_decision WHERE exercise_id = ?", String.class, id))
                    .isEqualTo("not_checked");
        }
    }

    @Test
    void discardedOwnPuzzlesAreLeftOut() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(OWN_PUZZLE_POSITION));
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            jdbc.update("""
                    INSERT INTO training_own_puzzle (
                        account_id, game_source, game_id, source_ply, analysis_version_id,
                        position_fen, previous_move_uci, solution_uci, label, phase,
                        game_played_at_ms, created_at_ms
                    ) VALUES (?, 'lichess', 'italian1', 7, 11, ?, 'g8f6', 'f3g5 d7d5 e4d5',
                              'mistake', 'middlegame', 0, 0)
                    """, OWNER, OWN_PUZZLE_POSITION.positionFen());
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            assertThat(loop.overview(OWNER).ownPuzzlePositions()).isEqualTo(1);

            jdbc.update("""
                    INSERT INTO training_own_puzzle_discard (account_id, puzzle_id, discarded_at_ms)
                    SELECT account_id, id, 0 FROM training_own_puzzle
                    """);

            assertThat(loop.overview(OWNER).ownPuzzlePositions()).isZero();
            assertThat(loop.next(OWNER, NO_LIBRARY).outcome()).isEqualTo(NextOutcome.NO_POSITION);
        }
    }

    @Test
    void libraryPuzzlesComeFromTheRatingRangeAndRevealTheirSourceAtTheEnd() {
        try (var application = start()) {
            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            assertThat(loop.overview(OWNER).libraryAvailable()).isTrue();

            Exercise exercise = started(loop.next(OWNER, WHOLE_LIBRARY));
            Map<String, Object> puzzle = jdbc.queryForMap("""
                    SELECT p.external_id, p.solution_uci, p.setup_move_uci, c.rating
                    FROM training_loop_exercise e
                    JOIN training_puzzle p ON p.id = e.item_id
                    JOIN training_puzzle_current c ON c.puzzle_id = p.id
                    WHERE e.id = ? AND e.source = 'library'
                    """, exercise.exerciseId());
            assertThat(exercise.lastMove()).isEqualTo(puzzle.get("setup_move_uci"));
            assertThat(exercise.range()).isEqualTo(WHOLE_LIBRARY);

            List<String> solution = List.of(((String) puzzle.get("solution_uci")).split(" "));
            Feedback feedback = null;
            for (int decision = 0; decision < (solution.size() + 1) / 2; decision++) {
                feedback = committed(loop.commit(OWNER, exercise.exerciseId(), decision, HelpLevel.FULL,
                        answer(solution.get(2 * decision))));
                assertThat(feedback.moveResult()).isEqualTo(MoveResult.CHECKED_ANSWER);
                assertThat(feedback.source() == null).isEqualTo(feedback.next() != null);
                if (feedback.next() != null) {
                    assertThat(feedback.referenceLine())
                            .containsExactlyElementsOf(solution.subList(2 * decision, 2 * decision + 2));
                }
            }
            assertThat(feedback.source().source()).isEqualTo(Source.LIBRARY);
            assertThat(feedback.source().puzzleId()).isEqualTo(puzzle.get("external_id"));
            assertThat(feedback.source().rating()).isEqualTo(puzzle.get("rating"));
            assertThat(feedback.source().themes()).isNotEmpty();

            // A range with no Puzzle and no game positions has nothing to draw.
            assertThat(loop.next(OWNER, NO_LIBRARY).outcome()).isEqualTo(NextOutcome.NO_POSITION);
            assertThatThrownBy(() -> new RatingRange(1500, 1550)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void theLoopNeverTouchesPuzzleTrainingCourseProgressOrGuidedReasoning() {
        try (var application = start()) {
            application.getBean(PuzzleLoopPositions.class).collect(OWNER, List.of(OWN_PUZZLE_POSITION, ORDINARY_ONE));
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            String[] untouched = {
                    "training_puzzle_attempt",
                    "training_puzzle_performance",
                    "training_own_puzzle",
                    "training_own_puzzle_attempt",
                    "training_own_puzzle_performance",
                    "training_course_lesson_progress",
                    "training_course_exercise_progress",
                    "training_course_exercise_attempt",
                    "training_thinking_attempt"};
            Map<String, Integer> before = counts(jdbc, untouched);

            PuzzleLoop loop = application.getBean(PuzzleLoop.class);
            for (int round = 0; round < 4; round++) {
                Exercise exercise = started(loop.next(OWNER, WHOLE_LIBRARY));
                Feedback feedback = committed(loop.commit(OWNER, exercise.exerciseId(), 0, HelpLevel.FULL,
                        new Response(answers(new Answer("", true)), null, true)));
                while (feedback.next() != null) {
                    feedback = committed(loop.commit(OWNER, exercise.exerciseId(),
                            feedback.next().decisionIndex(), HelpLevel.FULL,
                            new Response(answers(new Answer("", true)), null, true)));
                }
            }

            assertThat(counts(jdbc, untouched)).isEqualTo(before);
            assertThat(loop.overview(OWNER).counts().finishedExercises()).isEqualTo(4);
        }
    }

    private static Map<String, Integer> counts(JdbcTemplate jdbc, String[] tables) {
        Map<String, Integer> counts = new HashMap<>();
        for (String table : tables) {
            counts.put(table, jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class));
        }
        return counts;
    }

    private static Exercise started(PuzzleLoop.NextResult result) {
        assertThat(result.outcome()).isEqualTo(NextOutcome.STARTED);
        return result.exercise();
    }

    private static Feedback committed(PuzzleLoop.CommitResult result) {
        assertThat(result.outcome()).isEqualTo(CommitOutcome.COMMITTED);
        return result.feedback();
    }

    private static Response answer(String move) {
        return new Response(answers(new Answer("My reasoning.", false)), move, false);
    }

    private static Map<Step, Answer> answers(Answer answer) {
        Map<Step, Answer> answers = new EnumMap<>(Step.class);
        for (Step step : Step.values()) {
            answers.put(step, answer);
        }
        return answers;
    }

    /** The owner's move after {@code moves}, with the opponent's last move into it. */
    private static NewGamePosition position(
            String gameId, Kind kind, String label, List<String> moves, List<String> accepted,
            List<String> reference) {
        ChessGame before = new ChessGame();
        before.playMoves(NotationType.UCI, moves.subList(0, moves.size() - 1));
        ChessGame after = new ChessGame();
        after.playMoves(NotationType.UCI, moves);
        return new NewGamePosition("lichess", gameId, moves.size() + 1, 11, kind, label, "middlegame",
                kind == Kind.OWN_PUZZLE ? "Italian Game" : null, before.getFen(), moves.getLast(),
                after.getFen(), accepted, reference, PLAYED);
    }

    private ConfigurableApplicationContext start() {
        return start(directory.resolve("runtime/chess-tweek.db"));
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + database, "--logging.level.root=OFF");
    }
}
