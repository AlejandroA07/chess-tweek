package com.chesstweek.practice.application;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.practice.api.GuidedGames.Answer;
import com.chesstweek.practice.api.GuidedGames.AttemptState;
import com.chesstweek.practice.api.GuidedGames.Ending;
import com.chesstweek.practice.api.GuidedGames.Game;
import com.chesstweek.practice.api.GuidedGames.HelpLevel;
import com.chesstweek.practice.api.GuidedGames.Outcome;
import com.chesstweek.practice.api.GuidedGames.Phase;
import com.chesstweek.practice.api.GuidedGames.Response;
import com.chesstweek.practice.api.GuidedGames.Result;
import com.chesstweek.practice.api.GuidedGames.Review;
import com.chesstweek.practice.api.GuidedGames.Side;
import com.chesstweek.practice.api.GuidedGames.Step;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GuidedGamePersistenceTest {

    private static final String OWNER = "owner-id";
    private static final String OTHER = "other-id";
    private static final GuidedGames.Opponent MOST_PLAYED = GuidedGames.Opponent.commonReplies(1, 1);

    @TempDir
    Path directory;

    @Test
    void aGameAlternatesTheOwnersReviewedMovesAndStockfishsReplies() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long id;
        long unsaved;
        try (var application = start(database)) {
            GuidedGames games = games(application);
            Game game = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED);
            id = game.id();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.ply()).isZero();
            assertThat(game.lastMove()).isNull();
            assertThat(game.rating()).isEqualTo(1500);
            assertThat(game.saved()).isFalse();

            // A move with an error is kept at once with its review (owner decision, 2026-12-09).
            assertThat(games.propose(OWNER, id, 0, HelpLevel.CUES, answer("e2e4"),
                    review("inaccuracy", List.of("e2e4", "e7e5"), List.of("e7e5", "g1f3")))).isEqualTo(Outcome.DONE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            assertThat(game.openingPlies()).isZero();
            assertThat(game.ply()).isEqualTo(1);
            assertThat(game.opponent()).isEqualTo(MOST_PLAYED);
            GuidedGames.Attempt kept = game.moves().getFirst().attempts().getLast();
            assertThat(kept.state()).isEqualTo(AttemptState.KEPT);
            assertThat(kept.moveSan()).isEqualTo("e4");
            assertThat(kept.review().review().label()).isEqualTo("inaccuracy");
            assertThat(kept.review().bestLineSan()).containsExactly("e4", "e5");
            assertThat(kept.review().answerLineSan()).containsExactly("e5", "Nf3");
            assertThat(kept.review().secondLineSan()).isEmpty();
            assertThat(kept.review().review().whiteCpAfter()).isNull();
            assertThat(kept.review().review().whiteMateAfter()).isNull();
            assertThat(kept.answers().get(Step.READ).text()).isEqualTo("My reasoning.");

            // A repeated commit is refused and changes nothing.
            assertThat(games.propose(OWNER, id, 0, HelpLevel.CUES, answer("d2d4"),
                    review("none", List.of("d2d4"), List.of("d7d5")))).isEqualTo(Outcome.STALE);

            // A stale reply at the wrong ply, or an illegal one, is refused.
            assertThat(games.reply(OWNER, id, 0, "e7e5")).isEqualTo(Outcome.STALE);
            assertThat(games.reply(OWNER, id, 1, "e2e4")).isEqualTo(Outcome.ILLEGAL_MOVE);
            assertThat(games.reply(OWNER, id, 1, "e7e5")).isEqualTo(Outcome.DONE);
            assertThat(games.reply(OWNER, id, 1, "e7e5")).isEqualTo(Outcome.STALE);
            assertThat(games.save(OWNER, id, null)).isEqualTo(GuidedGames.SaveOutcome.SAVED);
            unsaved = games.start(OTHER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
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
    void aTakenBackMoveStaysRecordedAndTheNewOneComesAfterIt() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 2000, null, List.of(), MOST_PLAYED).id();
            games.propose(OWNER, id, 0, HelpLevel.FULL, answer("f2f3"),
                    review("inaccuracy", List.of("e2e4"), List.of("e7e5")));
            games.reply(OWNER, id, 1, "e7e5");
            play(games, id, 2, "g2g4", List.of("d8h4"));

            // A move can be taken back only while it is still in the game.
            assertThat(games.takeBack(OWNER, id, 3)).isEqualTo(Outcome.STALE);
            assertThat(games.takeBack(OTHER, id, 0)).isEqualTo(Outcome.NOT_FOUND);
            // Taking back the first move removes every move after it.
            assertThat(games.takeBack(OWNER, id, 0)).isEqualTo(Outcome.DONE);
            assertThat(games.takeBack(OWNER, id, 0)).isEqualTo(Outcome.STALE);
            Game game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.ply()).isZero();
            assertThat(game.moves()).isEmpty();
            assertThat(game.retriedHere()).singleElement().satisfies(attempt -> {
                assertThat(attempt.move()).isEqualTo("f2f3");
                assertThat(attempt.answers()).containsKey(Step.READ);
                // Stockfish's better move stays hidden while the owner reasons again.
                assertThat(attempt.review()).isNull();
            });

            play(games, id, 0, "e2e4", List.of("e7e5"));
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.moves().getFirst().attempts()).extracting(GuidedGames.Attempt::state)
                    .containsExactly(AttemptState.RETRIED, AttemptState.KEPT);
            assertThat(game.moves().getFirst().attempts().getLast().helpLevel()).isEqualTo(HelpLevel.FULL);
            assertThat(game.moves().getFirst().attempts().getFirst().review().review().label()).isEqualTo("inaccuracy");
            assertThat(game.retriedHere()).isEmpty();
        }
    }

    @Test
    void deniesForeignIllegalAndMisshapenMoves() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            Review good = review("none", List.of("e2e4"), List.of("e7e5"));

            assertThat(games.propose(OTHER, id, 0, HelpLevel.FULL, answer("e2e4"), good)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.takeBack(OTHER, id, 0)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.reply(OTHER, id, 0, "e2e4")).isEqualTo(Outcome.NOT_FOUND);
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
            // Stockfish's second choice must replay and start with another move than its first.
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e4"),
                    new Review("none", "none", 0, 1000, 1000, List.of("e2e4"), List.of("e7e5"), List.of("e2e4", "e7e5"))))
                    .isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 0, HelpLevel.FULL, answer("e2e4"),
                    new Review("none", "none", 0, 1000, 1000, List.of("e2e4"), List.of("e7e5"), List.of("d2d5"))))
                    .isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 1, HelpLevel.FULL, answer("e2e4"), good)).isEqualTo(Outcome.STALE);
            assertThat(games.game(OWNER, id).orElseThrow().phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 399, null, List.of(), MOST_PLAYED)).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> games.start("bad id!", Side.WHITE, 1500, null, List.of(), MOST_PLAYED)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void aCheckmateEndsTheGameAndStoppingEndsAnUnfinishedOne() {
        try (var application = start()) {
            GuidedGames games = games(application);
            // The owner plays Black; Stockfish moves first.
            long id = games.start(OWNER, Side.BLACK, 1320, null, List.of(), MOST_PLAYED).id();
            assertThat(games.game(OWNER, id).orElseThrow().phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            games.reply(OWNER, id, 0, "f2f3");
            play(games, id, 1, "e7e5", List.of("g2g4"));
            games.reply(OWNER, id, 2, "g2g4");
            // 2...Qh4# ends the game: the review has no answer line and no score after the move.
            assertThat(games.propose(OWNER, id, 3, HelpLevel.FULL, answer("d8h4"),
                    new Review("none", "none", 0, 0, 0, List.of("d8h4"), List.of(), List.of(), null, -1)))
                    .isEqualTo(Outcome.INVALID);
            assertThat(games.propose(OWNER, id, 3, HelpLevel.FULL, answer("d8h4"),
                    review("none", List.of("d8h4"), List.of()))).isEqualTo(Outcome.DONE);

            Game mated = games.game(OWNER, id).orElseThrow();
            assertThat(mated.phase()).isEqualTo(Phase.FINISHED);
            assertThat(mated.result()).isEqualTo(Result.BLACK_WINS);
            assertThat(mated.ending()).isEqualTo(Ending.CHECKMATE);
            assertThat(mated.lastMoveSan()).isEqualTo("Qh4#");
            assertThat(games.stop(OWNER, id)).isEqualTo(Outcome.STALE);
            // Taking back the mating move makes the game unfinished again.
            assertThat(games.takeBack(OWNER, id, 3)).isEqualTo(Outcome.DONE);
            Game reopened = games.game(OWNER, id).orElseThrow();
            assertThat(reopened.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(reopened.result()).isNull();
            assertThat(reopened.ending()).isNull();
            assertThat(reopened.ply()).isEqualTo(3);

            long other = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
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
            long kept = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            play(games, kept, 0, "e2e4", List.of("e7e5"));
            games.reply(OWNER, kept, 1, "e7e5");
            games.propose(OWNER, kept, 2, HelpLevel.FULL, answer("g1h3"),
                    review("inaccuracy", List.of("g1f3"), List.of("d7d5")));
            games.takeBack(OWNER, kept, 2);
            assertThat(games.save(OWNER, kept, "  Italian try  ")).isEqualTo(GuidedGames.SaveOutcome.SAVED);
            assertThat(games.save(OTHER, kept, null)).isEqualTo(GuidedGames.SaveOutcome.NOT_FOUND);
            long discarded = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            long otherAccount = games.start(OTHER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();

            // A new game deletes the account's unsaved ones, never a saved one or another account's.
            long newest = games.start(OWNER, Side.BLACK, 1800, null, List.of(), MOST_PLAYED).id();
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
            long savedAgain = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            games.save(OWNER, savedAgain, null);
            assertThat(games.game(OWNER, newest)).isEmpty();
            assertThat(games.discardUnsaved()).isEqualTo(1);
            assertThat(games.game(OTHER, otherAccount)).isEmpty();
            assertThat(games.game(OWNER, savedAgain)).isPresent();
        }
    }

    @Test
    void aMoveKeptWithoutAVerdictCanBeJudgedLaterForEitherSide() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            assertThat(games.playUnjudged(OTHER, id, 0, "e2e4")).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.playUnjudged(OWNER, id, 0, "e2e5")).isEqualTo(Outcome.ILLEGAL_MOVE);
            assertThat(games.playUnjudged(OWNER, id, 0, "e2e4")).isEqualTo(Outcome.DONE);
            assertThat(games.playUnjudged(OWNER, id, 0, "e2e4")).isEqualTo(Outcome.STALE);
            assertThat(games.chooseReply(OWNER, id, 1, "e7e5")).isEqualTo(Outcome.DONE);
            Game game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.moves()).allSatisfy(move -> assertThat(move.attempts()).isEmpty());

            // A saved game says that nothing in it was judged.
            games.save(OWNER, id, null);
            assertThat(games.saved(OWNER)).singleElement().satisfies(saved -> assertThat(saved.judged()).isZero());

            Review first = review("inaccuracy", List.of("d2d4"), List.of("e7e5"));
            Review reply = review("mistake", List.of("c7c5"), List.of("g1f3"));
            String afterE4 = game.moves().getFirst().fen();
            assertThat(games.keepReview(OTHER, id, 0, game.startFen(), "e2e4", first)).isEqualTo(Outcome.NOT_FOUND);
            // A verdict is kept only on the move and position it was worked out for.
            assertThat(games.keepReview(OWNER, id, 0, game.startFen(), "d2d4", first)).isEqualTo(Outcome.STALE);
            assertThat(games.keepReview(OWNER, id, 1, game.startFen(), "e7e5", reply)).isEqualTo(Outcome.STALE);
            assertThat(games.keepReview(OWNER, id, 2, game.fen(), "g1f3", first)).isEqualTo(Outcome.STALE);
            assertThat(games.keepReview(OWNER, id, 0, game.startFen(), "e2e4", null)).isEqualTo(Outcome.INVALID);
            assertThat(games.keepReview(OWNER, id, 0, game.startFen(), "e2e4", first)).isEqualTo(Outcome.DONE);
            assertThat(games.keepReview(OWNER, id, 1, afterE4, "e7e5", reply)).isEqualTo(Outcome.DONE);
            // The first verdict stays.
            assertThat(games.keepReview(OWNER, id, 1, afterE4, "e7e5",
                    review("none", List.of("e7e5"), List.of("g1f3")))).isEqualTo(Outcome.DONE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.moves()).extracting(move -> move.attempts().getLast().review().review().label())
                    .containsExactly("inaccuracy", "mistake");

            // The list of saved games counts the errors of the owner's side only.
            assertThat(games.saved(OWNER)).singleElement().satisfies(saved -> {
                assertThat(saved.judged()).isEqualTo(1);
                assertThat(saved.inaccuracies()).isEqualTo(1);
                assertThat(saved.mistakes()).isZero();
            });
        }
    }

    @Test
    void anOpponentsMoveIsTakenBackAndPlayedAgain() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of("e2e4"), MOST_PLAYED).id();
            games.chooseReply(OWNER, id, 1, "e7e5");
            Game game = games.game(OWNER, id).orElseThrow();
            games.keepReview(OWNER, id, 1, game.moves().getFirst().fen(), "e7e5",
                    review("mistake", List.of("c7c5"), List.of("g1f3")));
            games.playUnjudged(OWNER, id, 2, "g1f3");

            // Not a move from before the game began.
            assertThat(games.takeBack(OWNER, id, 0)).isEqualTo(Outcome.INVALID);
            assertThat(games.keepReview(OWNER, id, 0, game.startFen(), "e2e4",
                    review("none", List.of("e2e4"), List.of("e7e5")))).isEqualTo(Outcome.INVALID);
            assertThat(games.takeBack(OWNER, id, 1)).isEqualTo(Outcome.DONE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            assertThat(game.ply()).isEqualTo(1);
            // The other reply does not carry the verdict of the one it replaced.
            assertThat(games.chooseReply(OWNER, id, 1, "c7c5")).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, id).orElseThrow().moves().get(1).attempts()).isEmpty();
        }
    }

    @Test
    void theOwnerChoosesRepliesSwitchesSidesAndChangesTheOpponentMidGame() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of(), GuidedGames.Opponent.commonReplies(1, 1)).id();
            play(games, id, 0, "e2e4", List.of("e7e5"));
            // Manual: the owner chooses the opponent's reply.
            assertThat(games.chooseReply(OWNER, id, 1, "c7c5")).isEqualTo(Outcome.DONE);
            assertThat(games.chooseReply(OWNER, id, 1, "c7c5")).isEqualTo(Outcome.STALE);
            Game game = games.game(OWNER, id).orElseThrow();
            assertThat(game.moves().get(1).manual()).isTrue();
            assertThat(game.moves().get(1).reply()).isNull();
            assertThat(game.moves().getFirst().manual()).isFalse();

            // Flipping the board on the owner's turn hands White to the opponent: Black is the owner's now.
            assertThat(games.switchSide(OWNER, id, 1)).isEqualTo(Outcome.STALE);
            assertThat(games.switchSide(OTHER, id, 2)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.switchSide(OWNER, id, 2)).isEqualTo(Outcome.DONE);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.ownerSide()).isEqualTo(Side.BLACK);
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            // Earlier moves keep who played them.
            assertThat(game.moves()).extracting(GuidedGames.Move::byOwner).containsExactly(true, false);
            games.reply(OWNER, id, 2, "g1f3");
            play(games, id, 3, "d7d6", List.of("d2d4"));

            // The opponent and Stockfish's rating can change for the rest of the game.
            assertThat(games.setOpponent(OWNER, id, GuidedGames.Opponent.commonReplies(2, 5), 1800)).isEqualTo(Outcome.DONE);
            assertThat(games.setOpponent(OWNER, id, GuidedGames.Opponent.commonReplies(2, 5), 3201)).isEqualTo(Outcome.INVALID);
            assertThat(games.setOpponent(OTHER, id, GuidedGames.Opponent.stockfish(), 1500)).isEqualTo(Outcome.NOT_FOUND);
            game = games.game(OWNER, id).orElseThrow();
            assertThat(game.opponent()).isEqualTo(GuidedGames.Opponent.commonReplies(2, 5));
            assertThat(game.rating()).isEqualTo(1800);

            // A finished game cannot switch sides.
            assertThat(games.stop(OWNER, id)).isEqualTo(Outcome.DONE);
            assertThat(games.switchSide(OWNER, id, 4)).isEqualTo(Outcome.STALE);
        }
    }

    @Test
    void aMissedMateIsKeptWithItsReview() {
        try (var application = start()) {
            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            assertThat(games.propose(OWNER, id, 0, HelpLevel.CUES, answer("e2e4"),
                    new Review("none", "missed_mate", 0, 1000, 1000, List.of("e2e4"), List.of("e7e5"),
                            List.of("d2d4", "d7d5"), null, 4))).isEqualTo(Outcome.DONE);
            Game game = games.game(OWNER, id).orElseThrow();
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            GuidedGames.ReviewView kept = game.moves().getFirst().attempts().getLast().review();
            assertThat(kept.review().mateEvent()).isEqualTo("missed_mate");
            // Stockfish's second choice is kept with the review, in UCI and standard notation.
            assertThat(kept.review().secondLine()).containsExactly("d2d4", "d7d5");
            assertThat(kept.secondLineSan()).containsExactly("d4", "d5");
            // The score after the move is kept for the evaluation bar.
            assertThat(kept.review().whiteMateAfter()).isEqualTo(4);
            assertThat(kept.review().whiteCpAfter()).isNull();
        }
    }

    @Test
    void aGameAgainstCommonRepliesKeepsHowEachReplyWasChosen() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long id;
        try (var application = start(database)) {
            GuidedGames games = games(application);
            GuidedGames.Opponent opponent = GuidedGames.Opponent.commonReplies(2, 4);
            Game game = games.start(OWNER, Side.BLACK, 1700, null, List.of(), opponent);
            id = game.id();
            assertThat(game.opponent()).isEqualTo(opponent);
            assertThat(game.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            // The third most played of five replies, played in 1,200 games.
            assertThat(games.reply(OWNER, id, 0, "d2d4", new GuidedGames.ReplyChoice(3, 5, 1200))).isEqualTo(Outcome.DONE);
            play(games, id, 1, "d7d5", List.of("c2c4"));
            // Where no games were left, Stockfish played: no choice is kept.
            assertThat(games.reply(OWNER, id, 2, "c2c4")).isEqualTo(Outcome.DONE);
            games.save(OWNER, id, null);

            // A game against Stockfish, as saved before 2026-12-09, plays no common reply.
            long stockfish = games.start(OWNER, Side.BLACK, 1500, null, List.of(), GuidedGames.Opponent.stockfish()).id();
            assertThat(games.reply(OWNER, stockfish, 0, "e2e4", new GuidedGames.ReplyChoice(1, 1, 10)))
                    .isEqualTo(Outcome.INVALID);
            assertThat(games.game(OWNER, stockfish).orElseThrow().ply()).isZero();
            assertThatThrownBy(() -> GuidedGames.Opponent.commonReplies(3, 2)).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> GuidedGames.Opponent.commonReplies(1, 13)).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> new GuidedGames.ReplyChoice(4, 3, 10)).isInstanceOf(IllegalArgumentException.class);
        }

        try (var restarted = start(database)) {
            Game game = games(restarted).game(OWNER, id).orElseThrow();
            assertThat(game.opponent()).isEqualTo(GuidedGames.Opponent.commonReplies(2, 4));
            assertThat(game.moves()).extracting(GuidedGames.Move::reply)
                    .containsExactly(new GuidedGames.ReplyChoice(3, 5, 1200), null, null);
            assertThat(games(restarted).saved(OWNER)).singleElement()
                    .satisfies(summary -> assertThat(summary.opponent()).isEqualTo(GuidedGames.Opponent.commonReplies(2, 4)));
        }
    }

    @Test
    void aGameStartsWhereTheoryEndedAndKeepsItsOpeningMovesApart() {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long id;
        try (var application = start(database)) {
            GuidedGames games = games(application);
            // 1. e4 e5 2. Nf3 Nc6: White is to move, so a White owner moves first.
            Game game = games.start(OWNER, Side.WHITE, 1600, null, List.of("e2e4", "e7e5", "g1f3", "b8c6"), MOST_PLAYED);
            id = game.id();
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.openingPlies()).isEqualTo(4);
            assertThat(game.ply()).isEqualTo(4);
            assertThat(game.lastMoveSan()).isEqualTo("Nc6");
            assertThat(game.previousFen()).isNotNull();
            assertThat(game.moves()).extracting(GuidedGames.Move::san).containsExactly("e4", "e5", "Nf3", "Nc6");
            assertThat(game.moves()).allSatisfy(move -> {
                assertThat(move.byOwner()).isFalse();
                assertThat(move.attempts()).isEmpty();
            });
            play(games, id, 4, "f1b5", List.of("a7a6"));
            assertThat(games.reply(OWNER, id, 5, "a7a6")).isEqualTo(Outcome.DONE);
            games.save(OWNER, id, null);

            // The same moves for a Black owner leave Stockfish to move first.
            Game black = games.start(OWNER, Side.BLACK, 1600, null, List.of("e2e4", "e7e5", "g1f3", "b8c6"), MOST_PLAYED);
            assertThat(black.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
        }

        try (var restarted = start(database)) {
            Game game = games(restarted).game(OWNER, id).orElseThrow();
            assertThat(game.openingPlies()).isEqualTo(4);
            assertThat(game.ply()).isEqualTo(6);
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.moves().get(4).byOwner()).isTrue();
            assertThat(games(restarted).saved(OWNER)).singleElement()
                    .satisfies(summary -> assertThat(summary.plies()).isEqualTo(6));
        }
    }

    @Test
    void aGameStartsWithALineWhoseMovesAreItsOwn() {
        try (var application = start()) {
            GuidedGames games = games(application);
            List<String> line = List.of("e2e4", "e7e5", "g1f3");
            Game white = games.startLine(OWNER, Side.WHITE, 1600, null, line, MOST_PLAYED).orElseThrow();
            assertThat(white.openingPlies()).isZero();
            assertThat(white.phase()).isEqualTo(Phase.ENGINE_TO_MOVE);
            assertThat(white.moves()).extracting(GuidedGames.Move::byOwner).containsExactly(true, false, true);
            // Its first move can be taken back and replaced, like any other.
            assertThat(games.takeBack(OWNER, white.id(), 0)).isEqualTo(Outcome.DONE);
            assertThat(games.playUnjudged(OWNER, white.id(), 0, "d2d4")).isEqualTo(Outcome.DONE);

            Game black = games.startLine(OWNER, Side.BLACK, 1600, null, line, MOST_PLAYED).orElseThrow();
            assertThat(black.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(black.moves()).extracting(GuidedGames.Move::byOwner).containsExactly(false, true, false);

            // From a position with Black to move.
            String fen = "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1";
            Game placed = games.startLine(OWNER, Side.WHITE, 1500, fen, List.of("g8f8"), MOST_PLAYED).orElseThrow();
            assertThat(placed.startFen()).isEqualTo(fen);
            assertThat(placed.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(placed.moves()).extracting(GuidedGames.Move::byOwner).containsExactly(false);

            // A refused line leaves the game that was there.
            assertThat(games.startLine(OWNER, Side.WHITE, 1500, null, List.of("e2e5"), MOST_PLAYED)).isEmpty();
            assertThat(games.startLine(OWNER, Side.WHITE, 1500, fen, List.of("g8f8", "d1d8"), MOST_PLAYED)).isEmpty();
            assertThat(games.game(OWNER, placed.id())).isPresent();
        }
    }

    @Test
    void aGameGoesOnAfterTheLongestLineItCanStartWith() {
        try (var application = start()) {
            GuidedGames games = games(application);
            List<String> line = longLine();
            assertThat(line).hasSize(GuidedGames.MAX_OPENING_PLIES);
            Game game = games.startLine(OWNER, Side.WHITE, 1500, null, line, MOST_PLAYED).orElseThrow();
            String next = ExplorerPosition.parse(game.fen()).orElseThrow().legalMoves().getFirst();
            assertThat(games.playUnjudged(OWNER, game.id(), line.size(), next)).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, game.id()).orElseThrow().ply()).isEqualTo(line.size() + 1);
        }
    }

    @Test
    void aGameStartsFromAPositionAndEndsOnItsBoard() {
        try (var application = start()) {
            GuidedGames games = games(application);
            // Black to move: after the opening move ...Kf8, the owner mates with Qd8#.
            String fen = "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1";
            Game game = games.start(OWNER, Side.WHITE, 1500, fen, List.of("g8f8"), MOST_PLAYED);
            assertThat(game.startFen()).isEqualTo(fen);
            assertThat(game.phase()).isEqualTo(Phase.OWNER_TO_MOVE);
            assertThat(game.openingPlies()).isEqualTo(1);
            assertThat(games.propose(OWNER, game.id(), 1, HelpLevel.CUES, answer("d1d8"),
                    review("none", List.of("d1d8"), List.of()))).isEqualTo(Outcome.DONE);
            Game mated = games.game(OWNER, game.id()).orElseThrow();
            assertThat(mated.phase()).isEqualTo(Phase.FINISHED);
            assertThat(mated.result()).isEqualTo(Result.WHITE_WINS);
            assertThat(mated.ending()).isEqualTo(Ending.CHECKMATE);
        }
    }

    @Test
    void deniesAnInvalidStartPosition() {
        try (var application = start()) {
            GuidedGames games = games(application);
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 1500, null, List.of("e2e5"), MOST_PLAYED))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 1500, "not a fen", List.of(), MOST_PLAYED))
                    .isInstanceOf(IllegalArgumentException.class);
            // A position where the game has already ended (Fool's mate) cannot be played on.
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 1500, null,
                    List.of("f2f3", "e7e5", "g2g4", "d8h4"), MOST_PLAYED)).isInstanceOf(IllegalArgumentException.class);
            List<String> tooMany = new ArrayList<>();
            for (int index = 0; index < 51; index++) {
                tooMany.addAll(List.of("g1f3", "g8f6", "f3g1", "f6g8"));
            }
            assertThatThrownBy(() -> games.start(OWNER, Side.WHITE, 1500, null, tooMany, MOST_PLAYED))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(games.saved(OWNER)).isEmpty();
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
                    "training_own_puzzle_attempt"};
            Map<String, Integer> before = counts(jdbc, untouched);

            GuidedGames games = games(application);
            long id = games.start(OWNER, Side.WHITE, 1500, null, List.of(), MOST_PLAYED).id();
            play(games, id, 0, "e2e4", List.of("e7e5"));
            games.reply(OWNER, id, 1, "e7e5");
            games.save(OWNER, id, null);

            assertThat(counts(jdbc, untouched)).isEqualTo(before);
        }
    }

    /** As many legal moves as a game can start with, without a mate or a draw on the way. */
    private static List<String> longLine() {
        for (long seed = 0; seed < 100; seed++) {
            var random = new Random(seed);
            var game = new ChessGame();
            var line = new ArrayList<String>();
            while (line.size() < GuidedGames.MAX_OPENING_PLIES && game.getGameResult() == null) {
                List<Move> legal = new ArrayList<>(game.getLegalMoves());
                legal.sort(Comparator.comparing(move -> game.getNotation(NotationType.UCI, move)));
                Move move = legal.get(random.nextInt(legal.size()));
                line.add(game.getNotation(NotationType.UCI, move));
                game.playMove(move);
            }
            if (game.getGameResult() == null) {
                return line;
            }
        }
        throw new IllegalStateException("No line is long enough");
    }

    /** Plays a move without an error, which is kept at once. */
    private static void play(GuidedGames games, long id, int ply, String move, List<String> answerLine) {
        assertThat(games.propose(OWNER, id, ply, HelpLevel.FULL, answer(move), review("none", List.of(move), answerLine)))
                .isEqualTo(Outcome.DONE);
        Game game = games.game(OWNER, id).orElseThrow();
        assertThat(game.phase()).isIn(Phase.ENGINE_TO_MOVE, Phase.FINISHED);
        assertThat(game.moves().get(ply).attempts().getLast().state()).isEqualTo(AttemptState.KEPT);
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
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
