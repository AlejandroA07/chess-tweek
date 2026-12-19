package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.chesstweek.openings.api.OpeningExplorer.Answer;
import com.chesstweek.openings.api.OpeningExplorer.NextMove;
import com.chesstweek.openings.api.OpeningExplorer.Results;
import com.chesstweek.openings.api.OpeningExplorer.Statistics;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

class StudyMainLineTest {

    private static final Instant FETCHED = Instant.parse("2026-11-30T10:00:00Z");
    /** 1. d4 d5 2. Bf4: the London System. */
    private static final ExplorerPosition LONDON = ExplorerLine.play(
            ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow(),
            List.of("d2d4", "d7d5", "c1f4")).orElseThrow().end();

    private final List<String> asked = new ArrayList<>();
    private final Map<Integer, Answer> answers = new HashMap<>();

    @Test
    void followsTheMostPlayedMastersMoveUntilNoMoveHasTwoGames() {
        answers.put(0, success(500, "London System", move("g8f6", "Nf6", 300), move("c7c5", "c5", 150)));
        answers.put(1, success(300, null, move("g1f3", "Nf3", 40), move("e2e3", "e3", 200)));
        answers.put(2, success(200, "London System: Main", move("c7c5", "c5", 120)));
        answers.put(3, success(120, null, move("c2c3", "c3", 1), move("d4c5", "dxc5", 1)));

        var walked = (StudyMainLine.Walked) walk();

        assertThat(walked.walk().steps()).extracting(StudyMainLine.Step::san).containsExactly("Nf6", "e3", "c5");
        assertThat(walked.walk().steps()).extracting(StudyMainLine.Step::games).containsExactly(300L, 200L, 120L);
        assertThat(walked.walk().ending()).isEqualTo(StudyMainLine.Ending.LEFT_THEORY);
        assertThat(walked.walk().positionGames()).isEqualTo(500);
        assertThat(walked.walk().opening().name()).isEqualTo("London System: Main");
        assertThat(walked.walk().games()).hasSize(StudyMainLine.GAMES);
        assertThat(asked).hasSize(4).first().isEqualTo(LONDON.fen());
    }

    @Test
    void followsTheoryPastTwentyMovesToItsRealEnd() {
        assertThat(StudyMainLine.MAX_PLIES).isEqualTo(200);
        String[][] line = {
            {"g8f6", "Nf6"}, {"e2e3", "e3"}, {"c7c5", "c5"}, {"c2c3", "c3"}, {"b8c6", "Nc6"}, {"b1d2", "Nd2"},
            {"e7e6", "e6"}, {"g1f3", "Nf3"}, {"f8d6", "Bd6"}, {"f4g3", "Bg3"}, {"e8g8", "O-O"}, {"f1d3", "Bd3"},
            {"b7b6", "b6"}, {"f3e5", "Ne5"}, {"c8b7", "Bb7"}, {"f2f4", "f4"}, {"a8c8", "Rc8"}, {"d1f3", "Qf3"},
            {"c6e7", "Ne7"}, {"a2a3", "a3"}, {"e7g6", "Ng6"}, {"h2h4", "h4"},
        };
        for (int ply = 0; ply < line.length; ply++) {
            answers.put(ply, success(50, null, move(line[ply][0], line[ply][1], 50)));
        }

        var walked = (StudyMainLine.Walked) walk();

        assertThat(walked.walk().steps()).hasSize(22);
        assertThat(walked.walk().ending()).isEqualTo(StudyMainLine.Ending.LEFT_THEORY);
    }

    @Test
    void stopsWhenTheMainLineRepeatsAPosition() {
        for (int ply = 0; ply < 40; ply++) {
            answers.put(ply, ply % 4 == 0 ? success(9, null, move("g8f6", "Nf6", 9))
                    : ply % 4 == 1 ? success(9, null, move("b1c3", "Nc3", 9))
                    : ply % 4 == 2 ? success(9, null, move("f6g8", "Ng8", 9))
                    : success(9, null, move("c3b1", "Nb1", 9)));
        }

        var walked = (StudyMainLine.Walked) walk();

        assertThat(walked.walk().steps()).extracting(StudyMainLine.Step::san)
                .containsExactly("Nf6", "Nc3", "Ng8", "Nb1");
        assertThat(walked.walk().ending()).isEqualTo(StudyMainLine.Ending.REPETITION);
        assertThat(asked).hasSize(4);
    }

    @Test
    void stopsAtTheSafetyLimitWithoutAskingFurther() {
        answers.put(0, success(50, null, move("g8f6", "Nf6", 50)));
        answers.put(1, success(50, null, move("e2e3", "e3", 50)));

        var walked = (StudyMainLine.Walked) StudyMainLine.walk(LONDON, position -> {
            asked.add(position.fen());
            return answers.getOrDefault(asked.size() - 1, success(0, null));
        }, 2);

        assertThat(walked.walk().steps()).hasSize(2);
        assertThat(walked.walk().ending()).isEqualTo(StudyMainLine.Ending.PLY_LIMIT);
        assertThat(asked).hasSize(2);
    }

    @Test
    void keepsTheStepsSoFarWhenALaterAnswerFailsAndReportsAFirstFailure() {
        answers.put(0, success(500, null, move("g8f6", "Nf6", 300)));
        answers.put(1, Answer.failed(Answer.Status.UNAVAILABLE, null));
        var interrupted = (StudyMainLine.Walked) walk();
        assertThat(interrupted.walk().steps()).extracting(StudyMainLine.Step::san).containsExactly("Nf6");
        assertThat(interrupted.walk().ending()).isEqualTo(StudyMainLine.Ending.INTERRUPTED);

        asked.clear();
        answers.put(0, Answer.failed(Answer.Status.RATE_LIMITED, 30L));
        assertThat(walk()).isInstanceOfSatisfying(StudyMainLine.Failed.class,
                failed -> assertThat(failed.answer().retryAfterSeconds()).isEqualTo(30L));
    }

    @Test
    void endsAtOnceWhenTheVariationIsAlreadyOutOfTheoryAndIgnoresIllegalMoves() {
        answers.put(0, success(1, null, move("g8f6", "Nf6", 1)));
        assertThat(((StudyMainLine.Walked) walk()).walk().steps()).isEmpty();

        asked.clear();
        answers.put(0, success(50, null, move("e1g1", "O-O", 50)));
        var walked = (StudyMainLine.Walked) walk();
        assertThat(walked.walk().steps()).isEmpty();
        assertThat(walked.walk().ending()).isEqualTo(StudyMainLine.Ending.LEFT_THEORY);
    }

    @Test
    void marksTheWalkStaleWhenAnyAnswerWasASavedCopy() {
        answers.put(0, success(500, null, move("g8f6", "Nf6", 300)));
        answers.put(1, Answer.success(success(300, null).statistics().asStale()));

        assertThat(((StudyMainLine.Walked) walk()).walk().stale()).isTrue();
    }

    private StudyMainLine.Outcome walk() {
        return StudyMainLine.walk(LONDON, position -> {
            asked.add(position.fen());
            return answers.getOrDefault(asked.size() - 1, success(0, null));
        });
    }

    private static NextMove move(String uci, String san, long games) {
        return new NextMove(uci, san, 2500, new Results(games, 0, 0), null);
    }

    private static Answer success(long games, String opening, NextMove... moves) {
        var topGames = new ArrayList<OpeningExplorer.TopGame>();
        for (int i = 0; i < 15; i++) {
            topGames.add(new OpeningExplorer.TopGame(
                    "game%04d".formatted(i), "g8f6",
                    new OpeningExplorer.Player("White " + i, 2700, "GM"),
                    new OpeningExplorer.Player("Black " + i, 2650, null), null, 2020));
        }
        return Answer.success(new Statistics(
                opening == null ? null : new OpeningExplorer.Opening("D02", opening),
                new Results(games, 0, 0), List.of(moves), topGames, FETCHED, false));
    }
}
