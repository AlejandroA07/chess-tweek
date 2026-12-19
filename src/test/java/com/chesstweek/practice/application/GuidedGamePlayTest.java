package com.chesstweek.practice.application;

import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;

/** How a common reply is chosen from what Lichess lists. */
class GuidedGamePlayTest {

    private final GuidedGamePlay play = new GuidedGamePlay(null, null, null, null, null, new Random(7));

    @Test
    void aRangePlaysEachOfItsRanksAndAFixedRankAlwaysThatOne() {
        assertThat(draws(GuidedGames.Opponent.commonReplies(2, 4), 12)).containsExactlyInAnyOrder(2, 3, 4);
        assertThat(draws(GuidedGames.Opponent.commonReplies(1, 1), 12)).containsExactly(1);
        assertThat(draws(GuidedGames.Opponent.commonReplies(12, 12), 12)).containsExactly(12);
    }

    @Test
    void aRankPastTheRepliesPlayedFallsBackToTheLeastPlayedOfThem() {
        // Only three replies were played here.
        assertThat(draws(GuidedGames.Opponent.commonReplies(2, 4), 3)).containsExactlyInAnyOrder(2, 3);
        assertThat(draws(GuidedGames.Opponent.commonReplies(9, 11), 3)).containsExactly(3);
        assertThat(draws(GuidedGames.Opponent.commonReplies(1, 12), 1)).containsExactly(1);
    }

    @Test
    void keepsOnlyLegalPlayedRepliesTheMostPlayedFirst() {
        ExplorerPosition start = ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();
        List<OpeningExplorer.NextMove> replies = GuidedGamePlay.commonReplies(start, List.of(
                move("e2e4", 5000), move("e2e5", 9000), move("g1f3", 0), move("d2d4", 3000), move("c2c4", 7000)));
        assertThat(replies).extracting(OpeningExplorer.NextMove::uci).containsExactly("c2c4", "e2e4", "d2d4");
    }

    @Test
    void theSecondLineIsTheSearchsNextLegalLineWithAnotherFirstMove() {
        ExplorerPosition start = ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();
        ExplorerPosition after = ExplorerLine.play(start, List.of("e2e4")).orElseThrow().end();
        // Engine output is untrusted: a repeat of the best move and an illegal line are passed over.
        GuidedGames.Review review = GuidedGamePlay.review(judgement(
                List.of(line("d2d4", "d7d5"), line("d2d4", "g8f6"), line("e2e5"), line("c2c4", "e7e5", "a1a8"))),
                start, after);
        assertThat(review.bestLine()).containsExactly("d2d4", "d7d5");
        assertThat(review.secondLine()).containsExactly("c2c4", "e7e5");
        // Stockfish's score after the move, from White's side, for the evaluation bar.
        assertThat(review.whiteExpectedAfter()).isEqualTo(900);
        assertThat(review.whiteCpAfter()).isEqualTo(-10);
        assertThat(review.whiteMateAfter()).isNull();
    }

    @Test
    void aSearchWithOneLineGivesNoSecondLine() {
        ExplorerPosition start = ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();
        ExplorerPosition after = ExplorerLine.play(start, List.of("e2e4")).orElseThrow().end();
        assertThat(GuidedGamePlay.review(judgement(List.of(line("d2d4", "d7d5"))), start, after).secondLine()).isEmpty();
    }

    private static MoveJudge.Judgement judgement(List<GameReviews.Line> before) {
        var review = new GameReviews.JudgedMove(1, "e4", "e2e4", "start", "opening", "quick", "inaccuracy", "none",
                false, "d2d4", "d4", 1000, 900, 100, "none", before, List.of(), List.of(), null, null);
        return new MoveJudge.Judgement(false, MoveJudge.Label.INACCURACY, MoveJudge.MateEvent.NONE, 5.0, 1000, 900,
                new MoveJudge.Score(20, null), List.of("d2d4", "d7d5"), new MoveJudge.Score(-10, null),
                List.of("e7e5"), MoveJudge.Ending.NONE, review);
    }

    private static GameReviews.Line line(String... pv) {
        return new GameReviews.Line(pv[0], pv[0], 10, null, 300, 400, 300, List.of(pv), List.of(pv));
    }

    private Set<Integer> draws(GuidedGames.Opponent opponent, int listed) {
        Set<Integer> ranks = new HashSet<>();
        for (int draw = 0; draw < 200; draw++) {
            ranks.add(play.rank(opponent, listed));
        }
        return ranks;
    }

    private static OpeningExplorer.NextMove move(String uci, long games) {
        return new OpeningExplorer.NextMove(uci, uci, 1700, new OpeningExplorer.Results(games, 0, 0), null);
    }
}
