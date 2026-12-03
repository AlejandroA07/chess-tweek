package com.chesstweek.training;

import java.nio.file.Path;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.training.GuidedGames.AttemptState;
import com.chesstweek.training.GuidedGames.Ending;
import com.chesstweek.training.GuidedGames.Game;
import com.chesstweek.training.GuidedGames.Outcome;
import com.chesstweek.training.GuidedGames.Phase;
import com.chesstweek.training.GuidedGames.Result;
import com.chesstweek.training.GuidedGames.Review;
import com.chesstweek.training.GuidedGames.Side;
import com.chesstweek.training.ThinkingPractice.Answer;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.Step;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GuidedGamePersistenceTest {

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";

    @TempDir
    Path directory;

    @Test
    void aGameAlternatesTheOwnersReviewedMovesAndStockfishsReplies() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long id;
        long unsaved;
        try (var application = start(database)) {
            GuidedGames games = games(application);
            Game game = games.start(OWNER, Side.WHITE, 1500);
            id = game.id();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.ply()).isZero();
            assertThat(game.lastMove()).isNull();
            assertThat(game.rating()).isEqualTo(1500);
            assertThat(game.saved()).isFalse();

            assertThat(games.propose(OWNER, id, 0, HelpLevel.CUES, answer("e2e4"),
                    review("none", List.of("e2e4", "e7e5"), List.of("e7e5", "g1f3")))).isEqualTo(Outcome.DONE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.REVIEW);
            assertThat(game.pending().move()).isEqualTo("e2e4");
            assertThat(game.pending().moveSan()).isEqualTo("e4");
            assertThat(game.pending().review().bestLineSan()).containsExactly("e4", "e5");
            assertThat(game.pending().review().answerLineSan()).containsExactly("e5", "Nf3");
            assertThat(game.pending().answers().get(Step.READ).text()).isEqualTo("My reasoning.");

            // A repeated commit, or a reply before Keep, is refused and changes nothing.
            assertThat(games.propose(OWNER, id, 0, HelpLevel.CUES, answer("d2d4"),
                    review("none", List.of("d2d4"), List.of("d7d5")))).isEqualTo(Outcome.STALE);
            assertThat(games.reply(OWNER, id, 0, "e7e5")).isEqualTo(Outcome.STALE);

            assertThat(games.keep(OWNER, id, 0)).isEqualTo(Outcome.DONE);
            assertThat(games.keep(OWNER, id, 0)).isEqualTo(Outcome.STALE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            assertThat(game.ply()).isEqualTo(1);
            assertThat(game.pending()).isNull();

            // A stale reply at the wrong ply, or an illegal one, is refused.
            assertThat(games.reply(OWNER, id, 0, "e7e5")).isEqualTo(Outcome.STALE);
            assertThat(games.reply(OWNER, id, 1, "e2e4")).isEqualTo(Outcome.ILLEGAL_MOVE);
            assertThat(games.reply(OWNER, id, 1, "e7e5")).isEqualTo(Outcome.DONE);
            assertThat(games.reply(OWNER, id, 1, "e7e5")).isEqualTo(Outcome.STALE);
            assertThat(games.save(OWNER, id, null)).isEqualTo(GuidedGames.SaveOutcome.SAVED);
            unsaved = games.start(OTHER, Side.WHITE, 1500).id();
        }

        // A saved game is kept across a restart, at the owner's turn after Stockfish's reply;
        // the startup cleanup discards an unsaved one.
        try (var restarted = start(database)) {
            assertThat(games(restarted).game(OTHER, unsaved)).isEmpty();
            Game game = games(restarted).game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.ply()).isEqualTo(2);
            assertThat(game.lastMove()).isEqualTo("e7e5");
            assertThat(game.lastMoveSan()).isEqualTo("e5");
            assertThat(game.moves()).extracting(GuidedGames.Move::san).containsExactly("e4", "e5");
            assertThat(game.moves().get(0).byOwner()).isTrue();
            assertThat(game.moves().get(0).attempts()).singleElement()
                    .satisfies(attempt -> assertThat(attempt.state()).isEqualTo(AttemptState.KEPT));
            assertThat(game.moves().get(1).attempts()).isEmpty();
            assertThat(games(restarted).game(OTHER, id)).isEmpty();
        }
    }

    @Test
    void aRetriedMoveStaysRecordedAndTheKeptOneComesAfterIt() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 2000).id();
            games.propose(OWNER, id, 0, HelpLevel.FULL, answer("f2f3"),
                    review("inaccuracy", List.of("e2e4"), List.of("e7e5")));

            assertThat(games.retry(OWNER, id, 0)).isEqualTo(Outcome.DONE);
            Game game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.retriedHere()).singleElement().satisfies(attempt -> {
                assertThat(attempt.move()).isEqualTo("f2f3");
                assertThat(attempt.answers()).containsKey(Step.READ);
                // Stockfish's better move stays hidden while the owner reasons again.
                assertThat(attempt.review()).isNull();
            });

            games.propose(OWNER, id, 0, HelpLevel.NONE, answer("e2e4"), review("none", List.of("e2e4"), List.of("e7e5")));
            games.keep(OWNER, id, 0);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.moves().getFirst().attempts()).extracting(GuidedGames.Attempt::state)
                    .containsExactly(AttemptState.RETRIED, AttemptState.KEPT);
            assertThat(game.moves().getFirst().attempts().getLast().helpLevel()).isEqualTo(HelpLevel.NONE);
            assertThat(game.moves().getFirst().attempts().getFirst().review().review().label()).isEqualTo("inaccuracy");
            assertThat(game.retriedHere()).isEmpty();
        }
    }

    @Test
    void deniesForeignIllegalAndMisshapenMoves() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500).id();
            Review good = review("none", List.of("e2e4"), List.of("e7e5"));

            assertThat(games.propose(OTHER, id, 0, HelpLevel.FULL, answer("e2e4"), good)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.keep(OTHER, id, 0)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.stop(OTHER, id)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.delete(OTHER, id)).isFalse();
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e5"), good)).isEqualTo(Outcome.ILLEGAL_MOVE);
            assertThat(games.propose(OWNER, id, 0, null, answer("e2e4"), good)).isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL,
                    new Response(answers(new Answer("", true)), null, true), good)).isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL,
                    new Response(Map.of(Step.CHOOSE, new Answer("e4", false)), "e2e4", false), good))
                    .isEqualTo(Outcome.INVALID);
            // A review must use known labels and lines that replay, with an answer exactly when the game goes on.
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e4"),
                    review("brilliant", List.of("e2e4"), List.of("e7e5")))).isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e4"),
                    review("none", List.of("e2e5"), List.of("e7e5")))).isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e4"),
                    review("none", List.of("e2e4"), List.of()))).isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 1, HelpLevel.FULL, answer("e2e4"), good)).isEqualTo(Outcome.STALE);
            assertThat(games.game(OWNER, id).orElseThrow().phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 1000)).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> games.start("bad id!", Side.WHITE, 1500)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void aCheckmateEndsTheGameAndStoppingEndsAnUnfinishedOne() {
        try (var application = start()) {
            GuidedGames games = games(application);
            // The owner plays Black; Stockfish moves first.
            long id = games.start(OWNER, Side.BLACK, 1320).id();
            assertThat(games.game(OWNER, id).orElseThrow().phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            games.reply(OWNER, id, 0, "f2f3");
            play(games, id, 1, "e7e5", List.of("g2g4"));
            games.reply(OWNER, id, 2, "g2g4");
            // 2...Qh4# ends the game: the review has no answer line.
            assertThat(games.propose(OWNER, id, 3, HelpLevel.FULL, answer("d8h4"),
                    review("none", List.of("d8h4"), List.of()))).isEqualTo(Outcome.DONE);
            assertThat(games.keep(OWNER, id, 3)).isEqualTo(Outcome.DONE);

            Game mated = games.game(OWNER, id).orElseThrow();
            assertThat(mated.phase()).isEqualTo(Phase.FINISHED);
            assertThat(mated.result()).isEqualTo(Result.BLACK_WINS);
            assertThat(mated.ending()).isEqualTo(Ending.CHECKMATE);
            assertThat(mated.lastMoveSan()).isEqualTo("Qh4#");
            assertThat(games.stop(OWNER, id)).isEqualTo(Outcome.STALE);

            long other = games.start(OWNER, Side.WHITE, 1500).id();
            assertThat(games.stop(OWNER, other)).isEqualTo(Outcome.DONE);
            Game stopped = games.game(OWNER, other).orElseThrow();
            assertThat(stopped.result()).isEqualTo(Result.STOPPED);
            assertThat(stopped.ending()).isEqualTo(Ending.STOPPED);
            assertThat(games.propose(OWNER, other, 0, HelpLevel.FULL, answer("e2e4"),
                    review("none", List.of("e2e4"), List.of("e7e5")))).isEqualTo(Outcome.STALE);
        }
    }

    @Test
    void gamesAreDiscardedUnlessSaved() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long kept = games.start(OWNER, Side.WHITE, 1500).id();
            play(games, kept, 0, "e2e4", List.of("e7e5"));
            games.reply(OWNER, kept, 1, "e7e5");
            games.propose(OWNER, kept, 2, HelpLevel.FULL, answer("g1h3"),
                    review("inaccuracy", List.of("g1f3"), List.of("d7d5")));
            games.retry(OWNER, kept, 2);
            assertThat(games.save(OWNER, kept, "  Italian try  ")).isEqualTo(GuidedGames.SaveOutcome.SAVED);
            assertThat(games.save(OTHER, kept, null)).isEqualTo(GuidedGames.SaveOutcome.NOT_FOUND);
            long discarded = games.start(OWNER, Side.WHITE, 1500).id();
            long otherAccount = games.start(OTHER, Side.WHITE, 1500).id();

            // A new game deletes the account's unsaved ones, never a saved one or another account's.
            long newest = games.start(OWNER, Side.BLACK, 1800).id();
            assertThat(games.game(OWNER, discarded)).isEmpty();
            assertThat(games.game(OWNER, kept)).isPresent();
            assertThat(games.game(OTHER, otherAccount)).isPresent();
            assertThat(games.game(OWNER, newest)).isPresent();

            assertThat(games.saved(OWNER)).singleElement().satisfies(summary -> {
                assertThat(summary.id()).isEqualTo(kept);
                assertThat(summary.title()).isEqualTo("Italian try");
                assertThat(summary.plies()).isEqualTo(2);
                assertThat(summary.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
                assertThat(summary.inaccuracies()).isZero();
                assertThat(summary.retries()).isEqualTo(1);
            });
            assertThat(games.saved(OTHER)).isEmpty();
            // A saved game continues where it was left.
            assertThat(games.propose(OWNER, kept, 2, HelpLevel.FULL, answer("g1f3"),
                    review("none", List.of("g1f3"), List.of("b8c6")))).isEqualTo(Outcome.DONE);
            assertThat(games.delete(OWNER, kept)).isTrue();
            assertThat(games.saved(OWNER)).isEmpty();
            assertThatThrownBy(() -> games.save(OWNER, newest, " ")).isInstanceOf(IllegalArgumentException.class);

            // The startup cleanup removes every account's unsaved games and keeps the saved ones.
            // Starting this game already discarded the owner's unsaved one, so another account's remains.
            long savedAgain = games.start(OWNER, Side.WHITE, 1500).id();
            games.save(OWNER, savedAgain, null);
            assertThat(games.game(OWNER, newest)).isEmpty();
            assertThat(games.discardUnsaved()).isEqualTo(1);
            assertThat(games.game(OTHER, otherAccount)).isEmpty();
            assertThat(games.game(OWNER, savedAgain)).isPresent();
        }
    }

    @Test
    void guidedGamesNeverTouchGamesPuzzlesOrOtherPractice() {
        try (var application = start()) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            String[] untouched = {
                    "game_review_game",
                    "game_review_analysis_version",
                    "game_saved_playthrough",
                    "training_puzzle_attempt",
                    "training_own_puzzle",
                    "training_own_puzzle_attempt",
                    "training_thinking_attempt",
                    "training_loop_exercise"};
            Map<String, Integer> before = counts(jdbc, untouched);

            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500).id();
            play(games, id, 0, "e2e4", List.of("e7e5"));
            games.reply(OWNER, id, 1, "e7e5");
            games.save(OWNER, id, null);

            assertThat(counts(jdbc, untouched)).isEqualTo(before);
        }
    }

    private static void play(GuidedGames games, long id, int ply, String move, List<String> answerLine) {
        assertThat(games.propose(OWNER, id, ply, HelpLevel.FULL, answer(move), review("none", List.of(move), answerLine)))
                .isEqualTo(Outcome.DONE);
        assertThat(games.keep(OWNER, id, ply)).isEqualTo(Outcome.DONE);
    }

    private static Review review(String label, List<String> bestLine, List<String> answerLine) {
        return new Review(label, "none", label.equals("none") ? 1.5 : 9.0, 1000, 980, bestLine, answerLine);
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

    private static Map<String, Integer> counts(JdbcTemplate jdbc, String[] tables) {
        Map<String, Integer> counts = new HashMap<>();
        for (String table : tables) {
            counts.put(table, jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class));
        }
        return counts;
    }

    private static GuidedGames games(ConfigurableApplicationContext application) {
        return application.getBean(GuidedGames.class);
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
