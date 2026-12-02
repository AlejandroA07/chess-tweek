package com.chesstweek.training;

import java.nio.file.Path;
import java.util.EnumMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.training.ThinkingPractice.Answer;
import com.chesstweek.training.ThinkingPractice.CommitOutcome;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.Step;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ThinkingPracticePersistenceTest {

    private static final String FULL = "threat-full-routine";
    private static final String PREDICTION = "opportunity-prediction";
    private static final String EXAMPLE = "threat-worked-example";

    @Test
    void withholdsTheReferenceUntilTheWholeResponseIsCommittedOnce(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        try (var application = start(database)) {
            ThinkingPractice practice = application.getBean(ThinkingPractice.class);
            assertThat(practice.reference("owner-id", FULL).outcome())
                    .isEqualTo(ThinkingPractice.ReferenceOutcome.WITHHELD);

            long attempt = started(practice, "owner-id", FULL, HelpLevel.CUES);
            ThinkingPractice.CommitResult result =
                    practice.commit("owner-id", attempt, full("f2f4"));
            assertThat(result.outcome()).isEqualTo(CommitOutcome.COMMITTED);
            assertThat(result.committed().moveResult())
                    .isEqualTo(ThinkingPractice.MoveResult.CHECKED_ANSWER);
            assertThat(result.committed().kind())
                    .isEqualTo(ThinkingPractice.ExerciseKind.INDEPENDENT);
            assertThat(result.committed().referenceSeenBefore()).isFalse();
            assertThat(result.committed().reference().referenceLine()).startsWith("f2f4");
            assertThat(result.committed().moveSan()).isEqualTo("Qf4");

            // The same attempt cannot be committed twice.
            assertThat(practice.commit("owner-id", attempt, full("c1e1")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);
            assertThat(practice.reference("owner-id", FULL).outcome())
                    .isEqualTo(ThinkingPractice.ReferenceOutcome.SHOWN);
            // Another account has still not seen it.
            assertThat(practice.reference("other-id", FULL).outcome())
                    .isEqualTo(ThinkingPractice.ReferenceOutcome.WITHHELD);

            // Having seen the reference, a correct second answer is not independent.
            long again = started(practice, "owner-id", FULL, HelpLevel.NONE);
            ThinkingPractice.Committed second =
                    practice.commit("owner-id", again, full("f2f4")).committed();
            assertThat(second.kind()).isEqualTo(ThinkingPractice.ExerciseKind.ASSISTED);
            assertThat(second.referenceSeenBefore()).isTrue();
        }

        try (var restarted = start(database)) {
            ThinkingPractice.PositionProgress progress = restarted.getBean(ThinkingPractice.class)
                    .progress("owner-id").positions().get(FULL);
            assertThat(progress).isEqualTo(new ThinkingPractice.PositionProgress(
                    0, 2, 1,
                    ThinkingPractice.MoveResult.CHECKED_ANSWER,
                    ThinkingPractice.ExerciseKind.ASSISTED));
            assertThat(restarted.getBean(ThinkingPractice.class).progress("other-id").positions())
                    .isEmpty();
        }
    }

    @Test
    void deniesForeignStaleIllegalAndMisshapenResponses(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            ThinkingPractice practice = application.getBean(ThinkingPractice.class);
            long attempt = started(practice, "owner-id", FULL, HelpLevel.FULL);

            assertThat(practice.commit("other-id", attempt, full("f2f4")).outcome())
                    .isEqualTo(CommitOutcome.NOT_FOUND);
            assertThat(practice.commit("owner-id", 999_999, full("f2f4")).outcome())
                    .isEqualTo(CommitOutcome.NOT_FOUND);
            assertThat(practice.commit("owner-id", attempt, full("a1a8")).outcome())
                    .isEqualTo(CommitOutcome.ILLEGAL_MOVE);
            // A full routine needs all four steps; a prediction only Choose.
            assertThat(practice.commit("owner-id", attempt, prediction("f2f4")).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(practice.commit("owner-id", attempt, new Response(
                    answers(new Answer("   ", false)), "f2f4", false)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(practice.commit("owner-id", attempt, new Response(
                    answers(new Answer("x".repeat(1001), false)), "f2f4", false)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);
            assertThat(practice.commit("owner-id", attempt, new Response(
                    answers(new Answer("Reason.", false)), "f2f4", true)).outcome())
                    .isEqualTo(CommitOutcome.INVALID);

            // A newer attempt on the same position replaces the open one.
            long newer = started(practice, "owner-id", FULL, HelpLevel.FULL);
            assertThat(practice.commit("owner-id", attempt, full("f2f4")).outcome())
                    .isEqualTo(CommitOutcome.FINISHED);
            assertThat(practice.commit("owner-id", newer, new Response(
                    answers(new Answer("", true)), null, true)).committed().moveResult())
                    .isEqualTo(ThinkingPractice.MoveResult.NOT_SURE);

            // Worked examples take no attempt; responses take no view.
            assertThat(practice.start("owner-id", EXAMPLE, HelpLevel.FULL).outcome())
                    .isEqualTo(ThinkingPractice.StartOutcome.WORKED_EXAMPLE);
            assertThat(practice.viewExample("owner-id", FULL))
                    .isEqualTo(ThinkingPractice.ExampleOutcome.NOT_AN_EXAMPLE);
            assertThat(practice.start("owner-id", "no-such-position", HelpLevel.FULL).outcome())
                    .isEqualTo(ThinkingPractice.StartOutcome.NOT_FOUND);
            assertThatThrownBy(() -> practice.progress("bad id!"))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void predictionsAreAssistedAndSelfAssessmentStaysSeparate(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            ThinkingPractice practice = application.getBean(ThinkingPractice.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            long attempt = started(practice, "owner-id", PREDICTION, HelpLevel.FULL);

            assertThat(practice.assess("owner-id", attempt, Map.of(
                    Step.CHOOSE, ThinkingPractice.SelfAssessment.MATCHED)))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.NOT_COMMITTED);
            ThinkingPractice.Committed committed =
                    practice.commit("owner-id", attempt, prediction("h6h5")).committed();
            assertThat(committed.moveResult()).isEqualTo(ThinkingPractice.MoveResult.NOT_CHECKED);
            assertThat(committed.kind()).isEqualTo(ThinkingPractice.ExerciseKind.ASSISTED);

            assertThat(practice.assess("owner-id", attempt, Map.of(
                    Step.READ, ThinkingPractice.SelfAssessment.MATCHED)))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.INVALID);
            assertThat(practice.assess("other-id", attempt, Map.of(
                    Step.CHOOSE, ThinkingPractice.SelfAssessment.MATCHED)))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.NOT_FOUND);
            assertThat(practice.assess("owner-id", attempt, Map.of(
                    Step.CHOOSE, ThinkingPractice.SelfAssessment.PARTLY)))
                    .isEqualTo(ThinkingPractice.AssessmentOutcome.SAVED);
            assertThat(jdbc.queryForObject(
                    "SELECT self_assessment FROM training_thinking_answer WHERE attempt_id = ?",
                    String.class, attempt)).isEqualTo("partly");
            // The player's own assessment never changes the checked move result.
            assertThat(practice.progress("owner-id").positions().get(PREDICTION).lastMoveResult())
                    .isEqualTo(ThinkingPractice.MoveResult.NOT_CHECKED);

            assertThat(practice.viewExample("owner-id", EXAMPLE))
                    .isEqualTo(ThinkingPractice.ExampleOutcome.RECORDED);
            assertThat(practice.viewExample("owner-id", EXAMPLE))
                    .isEqualTo(ThinkingPractice.ExampleOutcome.RECORDED);
            assertThat(practice.progress("owner-id").positions().get(EXAMPLE).exampleViews())
                    .isEqualTo(2);
            assertThat(practice.reference("owner-id", EXAMPLE).outcome())
                    .isEqualTo(ThinkingPractice.ReferenceOutcome.SHOWN);
        }
    }

    @Test
    void practiceNeverTouchesPuzzleTrainingOrCourseProgress(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            ThinkingPractice practice = application.getBean(ThinkingPractice.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            String[] untouched = {
                    "training_puzzle_attempt",
                    "training_puzzle_performance",
                    "training_own_puzzle_attempt",
                    "training_own_puzzle_performance",
                    "training_course_lesson_progress",
                    "training_course_exercise_progress",
                    "training_course_exercise_attempt"};
            Map<String, Integer> before = counts(jdbc, untouched);

            practice.viewExample("owner-id", EXAMPLE);
            practice.commit("owner-id", started(practice, "owner-id", FULL, HelpLevel.FULL),
                    full("f2f4"));
            practice.commit("owner-id",
                    started(practice, "owner-id", PREDICTION, HelpLevel.CUES), prediction("h6c1"));

            assertThat(counts(jdbc, untouched)).isEqualTo(before);
            assertThat(jdbc.queryForObject(
                    "SELECT COUNT(*) FROM training_thinking_attempt", Integer.class)).isEqualTo(2);
        }
    }

    private static Map<String, Integer> counts(JdbcTemplate jdbc, String[] tables) {
        Map<String, Integer> counts = new java.util.HashMap<>();
        for (String table : tables) {
            counts.put(table, jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class));
        }
        return counts;
    }

    private static long started(
            ThinkingPractice practice, String account, String key, HelpLevel helpLevel) {
        ThinkingPractice.StartResult result = practice.start(account, key, helpLevel);
        assertThat(result.outcome()).isEqualTo(ThinkingPractice.StartOutcome.STARTED);
        return result.attemptId();
    }

    private static Response full(String move) {
        return new Response(answers(new Answer("My reasoning.", false)), move, false);
    }

    private static Response prediction(String move) {
        return new Response(Map.of(Step.CHOOSE, new Answer("Check and fork.", false)), move, false);
    }

    private static Map<Step, Answer> answers(Answer answer) {
        Map<Step, Answer> answers = new EnumMap<>(Step.class);
        for (Step step : Step.values()) {
            answers.put(step, answer);
        }
        return answers;
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + database, "--logging.level.root=OFF");
    }
}
