package com.chesstweek.composition.guidedgame;

import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.GuidedGames;
import com.chesstweek.training.OpeningExplorer;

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
