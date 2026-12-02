package com.chesstweek.training.internal.thinking;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.json.JsonMapper;

import com.chesstweek.training.ThinkingPractice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ThinkingPracticeContentTest {

    private static final ThinkingPracticeContent CONTENT =
            new ThinkingPracticeContentLoader(JsonMapper.builder().build()).content();

    @Test
    void shipsTwelvePositionsCoveringEveryThemeAtEveryStage() {
        ThinkingPractice.Catalog catalog = CONTENT.catalog();
        assertThat(catalog.positions()).hasSize(12);
        assertThat(catalog.themes()).extracting(ThinkingPractice.Theme::key)
                .containsExactly("threat", "opportunity", "unsafe-candidate", "ordinary");
        Map<String, List<ThinkingPractice.Stage>> stagesByTheme = catalog.positions().stream()
                .collect(Collectors.groupingBy(
                        ThinkingPractice.Position::themeKey,
                        Collectors.mapping(ThinkingPractice.Position::stage, Collectors.toList())));
        stagesByTheme.values().forEach(stages ->
                assertThat(stages).containsExactlyInAnyOrder(ThinkingPractice.Stage.values()));
        assertThat(catalog.routine()).extracting(ThinkingPractice.RoutineStep::step)
                .containsExactly(ThinkingPractice.Step.values());
    }

    @Test
    void everyPositionRecordsLichessProvenance() {
        for (ThinkingPractice.Position position : CONTENT.catalog().positions()) {
            ThinkingPractice.Source source = position.source();
            assertThat(source.gameId()).matches("[A-Za-z0-9]{8}");
            if (source.kind().equals("lichess-puzzle")) {
                assertThat(source.puzzleId()).isNotBlank();
            } else {
                assertThat(source.kind()).isEqualTo("lichess-game");
                assertThat(source.puzzleId()).isNull();
            }
        }
    }

    @Test
    void theCatalogShowsOnlyWhatEachStageAllowsBeforeAResponse() {
        for (ThinkingPractice.Position position : CONTENT.catalog().positions()) {
            ThinkingPractice.Reference reference = CONTENT.reference(position.key());
            switch (position.stage()) {
                case WORKED_EXAMPLE -> {
                    assertThat(position.workedReference()).isEqualTo(reference);
                    assertThat(position.givenSteps()).hasSize(4);
                }
                case PREDICTION -> {
                    assertThat(position.workedReference()).isNull();
                    assertThat(position.givenSteps()).containsOnlyKeys(ThinkingPractice.Step.READ);
                }
                case FULL_ROUTINE -> {
                    assertThat(position.workedReference()).isNull();
                    assertThat(position.givenSteps()).isEmpty();
                }
            }
        }
    }

    @Test
    void everyPositionLastMoveAnswerAndReferenceLineIsLegal() {
        for (ThinkingPractice.Position position : CONTENT.catalog().positions()) {
            ThinkingPractice.Reference reference = CONTENT.reference(position.key());
            assertThat(ThinkingPracticeContentLoader.isLegal(
                    position.previousFen(), position.lastMove())).isTrue();
            reference.acceptedMoves().forEach(move -> assertThat(
                    ThinkingPracticeContentLoader.isLegal(position.fen(), move))
                    .as(position.key() + " " + move).isTrue());
            assertThat(reference.acceptedMoves()).contains(reference.referenceLine().getFirst());
            assertThat(position.orientation().name().substring(0, 1).toLowerCase())
                    .isEqualTo(position.fen().split(" ")[1]);
        }
        // Standard notation is derived from the same moves.
        ThinkingPractice.Position threat = CONTENT.position("threat-worked-example").orElseThrow();
        assertThat(threat.lastMoveSan()).isEqualTo("Kxg7");
        assertThat(CONTENT.reference("threat-worked-example").acceptedMovesSan())
                .containsExactly("Qg1", "Qg3");
        assertThat(CONTENT.reference("opportunity-worked-example").referenceLineSan())
                .containsExactly("Qd5+", "Qe6", "Qxa8");
        // The position after the opponent's move is derived, not copied.
        assertThat(CONTENT.position("threat-worked-example").orElseThrow().fen())
                .startsWith("r6r/p1p3k1/2b1n1p1/1p3p2/4PP2/2PB4/PK5Q/7R w");
    }

    @Test
    void refusesContentWithAnIllegalLastMoveAnswerOrLine() {
        assertThatThrownBy(() -> ThinkingPracticeContentLoader.validate(
                definition(position("e2e5", List.of("e7e5"), List.of("e7e5")))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("illegal");
        assertThatThrownBy(() -> ThinkingPracticeContentLoader.validate(
                definition(position("e2e4", List.of("e7e4"), List.of("e7e4")))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Accepted move is illegal");
        assertThatThrownBy(() -> ThinkingPracticeContentLoader.validate(
                definition(position("e2e4", List.of("e7e5"), List.of("e7e5", "e4e5")))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Reference line is illegal");
        assertThatThrownBy(() -> ThinkingPracticeContentLoader.validate(
                definition(position("e2e4", List.of("e7e5"), List.of("d7d5")))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("accepted move");
        // A valid minimal definition loads.
        assertThat(ThinkingPracticeContentLoader.validate(
                definition(position("e2e4", List.of("e7e5"), List.of("e7e5", "g1f3"))))
                .catalog().positions()).hasSize(1);
    }

    private static ThinkingPracticeDefinition definition(
            ThinkingPracticeDefinition.PositionDefinition position) {
        List<ThinkingPracticeDefinition.RoutineStepDefinition> routine =
                Arrays.stream(ThinkingPractice.Step.values())
                        .map(step -> new ThinkingPracticeDefinition.RoutineStepDefinition(
                                step.name().toLowerCase(), step.name(), "Cue", List.of("Question?")))
                        .toList();
        return new ThinkingPracticeDefinition(
                ThinkingPractice.CONTENT_KEY,
                1,
                "Thinking Practice",
                "Attribution.",
                routine,
                List.of(new ThinkingPracticeDefinition.ThemeDefinition("threat", "Threat", "Text.")),
                List.of(position));
    }

    private static ThinkingPracticeDefinition.PositionDefinition position(
            String lastMove, List<String> accepted, List<String> line) {
        Map<String, String> steps = new HashMap<>();
        for (ThinkingPractice.Step step : ThinkingPractice.Step.values()) {
            steps.put(step.name().toLowerCase(), "Reasoning.");
        }
        return new ThinkingPracticeDefinition.PositionDefinition(
                "sample",
                "threat",
                "full-routine",
                new ThinkingPracticeDefinition.SourceDefinition("lichess-game", "abcdEFGH", null, 1),
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
                lastMove,
                accepted,
                line,
                steps,
                "Summary.");
    }
}
