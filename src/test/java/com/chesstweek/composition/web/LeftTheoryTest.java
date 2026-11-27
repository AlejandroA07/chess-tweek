package com.chesstweek.composition.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import org.junit.jupiter.api.Test;

import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;

import static org.assertj.core.api.Assertions.assertThat;

class LeftTheoryTest {

    private static final Instant FETCHED = Instant.parse("2026-11-27T10:00:00Z");

    @Test
    void findsTheFirstOwnMoveWithAtMostOneMastersGame() {
        var review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "d2d4", "d7d5", "f2f3", "e7e6");
        var masters = new FakeMasters(review);
        // Before 3. f3: the main moves are e5, Nc3, and exd5; f3 has one game.
        masters.answers.put(fenBefore(review, 5), statistics(
                move("e4e5", "e5", 900), move("b1c3", "Nc3", 700), move("e4d5", "exd5", 400),
                move("g1f3", "Nf3", 0), move("f2f3", "f3", 1)));

        var outcome = (LeftTheory.Left) LeftTheory.search("white", review.initialFen(), review.plies(), masters);

        assertThat(outcome.ply()).isEqualTo(5);
        assertThat(outcome.san()).isEqualTo("f3");
        assertThat(outcome.fenBefore()).isEqualTo(fenBefore(review, 5));
        assertThat(outcome.playedGames()).isEqualTo(1L);
        assertThat(outcome.positionGames()).isEqualTo(2_001L);
        assertThat(outcome.opponentLeftFirst()).isFalse();
        assertThat(outcome.mainMoves()).extracting(LeftTheory.MainMove::san).containsExactly("e5", "Nc3", "exd5");
        assertThat(outcome.mainMoves().getFirst().games()).isEqualTo(900);
        assertThat(outcome.checkedMoves()).isEqualTo(3);
        assertThat(outcome.stale()).isFalse();
        // Only the positions before the owner's moves are asked, in game order, and the search stops.
        assertThat(masters.asked).containsExactly(fenBefore(review, 1), fenBefore(review, 3), fenBefore(review, 5));
    }

    @Test
    void saysWhenTheOpponentLeftTheoryFirst() {
        var review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "a2a4", "d7d5");
        var masters = new FakeMasters(review);
        masters.answers.put(fenBefore(review, 4), statistics());

        var outcome = (LeftTheory.Left) LeftTheory.search("black", review.initialFen(), review.plies(), masters);

        assertThat(outcome.ply()).isEqualTo(4);
        assertThat(outcome.playedGames()).isZero();
        assertThat(outcome.positionGames()).isZero();
        assertThat(outcome.opponentLeftFirst()).isTrue();
        assertThat(outcome.mainMoves()).isEmpty();
        assertThat(outcome.checkedMoves()).isEqualTo(2);
    }

    @Test
    void aMoveMissingFromAFullListHasAnUnknownCount() {
        var review = GameReviewControllerTest.reviewOf("g1h3");
        var masters = new FakeMasters(review);
        var listed = new ArrayList<OpeningExplorer.NextMove>();
        String[][] moves = {
            {"d2d4", "d4"}, {"e2e4", "e4"}, {"g1f3", "Nf3"}, {"c2c4", "c4"}, {"g2g3", "g3"}, {"b2b3", "b3"},
            {"f2f4", "f4"}, {"b1c3", "Nc3"}, {"b2b4", "b4"}, {"e2e3", "e3"}, {"d2d3", "d3"}, {"c2c3", "c3"},
        };
        for (String[] next : moves) {
            listed.add(move(next[0], next[1], 50));
        }
        masters.answers.put(fenBefore(review, 1), statistics(listed.toArray(OpeningExplorer.NextMove[]::new)));

        var outcome = (LeftTheory.Left) LeftTheory.search("white", review.initialFen(), review.plies(), masters);

        assertThat(outcome.ply()).isEqualTo(1);
        assertThat(outcome.playedGames()).isNull();
        assertThat(outcome.opponentLeftFirst()).isFalse();
    }

    @Test
    void matchesCastlingWrittenAsTheKingTakingItsRook() {
        var review = GameReviewControllerTest.reviewOf(
                "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1", "g8f6");
        var masters = new FakeMasters(review);
        masters.answers.put(fenBefore(review, 7), statistics(move("e1h1", "O-O", 300), move("c2c3", "c3", 500)));

        var outcome = LeftTheory.search("white", review.initialFen(), review.plies(), masters);

        assertThat(outcome).isEqualTo(new LeftTheory.StayedInTheory(4, false));
    }

    @Test
    void checksAtMostFifteenOwnMoves() {
        var moves = new ArrayList<String>();
        for (int round = 0; round < 8; round++) {
            moves.addAll(List.of("g1f3", "g8f6", "f3g1", "f6g8"));
        }
        var review = GameReviewControllerTest.reviewOf(moves.toArray(String[]::new));
        var masters = new FakeMasters(review);

        var outcome = LeftTheory.search("black", review.initialFen(), review.plies(), masters);

        assertThat(outcome).isEqualTo(new LeftTheory.StayedInTheory(15, false));
        assertThat(masters.asked).hasSize(15);
    }

    @Test
    void aShortGameInTheoryChecksEveryOwnMove() {
        var review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "d2d4");

        var outcome = LeftTheory.search("white", review.initialFen(), review.plies(), new FakeMasters(review));

        assertThat(outcome).isEqualTo(new LeftTheory.StayedInTheory(2, false));
    }

    @Test
    void stopsAtTheFirstFailedAnswer() {
        var review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "d2d4", "d7d5", "e4e5");
        var masters = new FakeMasters(review);
        var limited = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.RATE_LIMITED, 90L);
        masters.failures.put(fenBefore(review, 3), limited);

        var outcome = LeftTheory.search("white", review.initialFen(), review.plies(), masters);

        assertThat(outcome).isEqualTo(new LeftTheory.Failed(limited));
        assertThat(masters.asked).containsExactly(fenBefore(review, 1), fenBefore(review, 3));
    }

    @Test
    void reportsThatASavedAnswerWasUsed() {
        var review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "d2d4");
        var masters = new FakeMasters(review);
        masters.answers.put(fenBefore(review, 3), statistics(move("d2d4", "d4", 800)).asStale());

        var outcome = LeftTheory.search("white", review.initialFen(), review.plies(), masters);

        assertThat(outcome).isEqualTo(new LeftTheory.StayedInTheory(2, true));
    }

    private static String fenBefore(GameReviews.GameReview review, int ply) {
        return ply == 1 ? review.initialFen() : review.plies().get(ply - 2).fen();
    }

    private static OpeningExplorer.NextMove move(String uci, String san, long games) {
        return new OpeningExplorer.NextMove(uci, san, 2400, new OpeningExplorer.Results(games, 0, 0), null);
    }

    private static OpeningExplorer.Statistics statistics(OpeningExplorer.NextMove... moves) {
        long total = 0;
        for (var move : moves) {
            total += move.results().white();
        }
        return new OpeningExplorer.Statistics(
                null, new OpeningExplorer.Results(total, 0, 0), List.of(moves), List.of(), FETCHED, false);
    }

    /** Lists the played move with 100 games unless a position has its own answer. */
    private static final class FakeMasters implements Function<ExplorerPosition, OpeningExplorer.Answer> {

        final Map<String, OpeningExplorer.Statistics> answers = new HashMap<>();
        final Map<String, OpeningExplorer.Answer> failures = new HashMap<>();
        final List<String> asked = new ArrayList<>();
        private final GameReviews.GameReview review;

        FakeMasters(GameReviews.GameReview review) {
            this.review = review;
        }

        @Override
        public OpeningExplorer.Answer apply(ExplorerPosition position) {
            String fen = position.fen();
            asked.add(fen);
            if (failures.containsKey(fen)) {
                return failures.get(fen);
            }
            if (answers.containsKey(fen)) {
                return OpeningExplorer.Answer.success(answers.get(fen));
            }
            for (GameReviews.Ply ply : review.plies()) {
                if (fenBefore(review, ply.ply()).equals(fen)) {
                    return OpeningExplorer.Answer.success(statistics(move(ply.uci(), ply.san(), 100)));
                }
            }
            throw new AssertionError("Unexpected position " + fen);
        }
    }
}
