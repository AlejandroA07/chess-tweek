package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.chesstweek.games.api.AnalysisCompletionListener;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameAnalysis;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.puzzles.api.OwnPuzzleRemoval;
import com.chesstweek.puzzles.api.OwnPuzzles;

/**
 * Turns every owner inaccuracy, mistake, and blunder of a just-completed My Moves analysis into an
 * Own Puzzle. Opponent Moves findings never create one, except in an imported game: neither side is
 * the owner's there, so its Test mode covers both (docs/specs/imported-page.md, decision 7). It reads only the public game review, so
 * the game-review and training modules stay independent.
 */
@Component
public class OwnPuzzleCreation implements AnalysisCompletionListener {

    private final GameReviews reviews;
    private final OwnPuzzles ownPuzzles;
    private final OwnPuzzleRemoval removal;
    private final GameDeletion deletion;

    OwnPuzzleCreation(GameReviews reviews, OwnPuzzles ownPuzzles, OwnPuzzleRemoval removal, GameDeletion deletion) {
        this.reviews = reviews;
        this.ownPuzzles = ownPuzzles;
        this.removal = removal;
        this.deletion = deletion;
    }

    @Override
    public void completed(String accountId, GameRef game, GameAnalysis.Perspective perspective) {
        if (perspective == GameAnalysis.Perspective.OPPONENT_MOVES && !imported(game)) {
            return;
        }
        create(accountId, game);
    }

    /** Makes the game's missing Own Puzzles from its stored analysis, if it has one. */
    void create(String accountId, GameRef game) {
        create(accountId, game, GameReviews.Side.MY_MOVES);
        if (imported(game)) {
            create(accountId, game, GameReviews.Side.OPPONENT_MOVES);
        }
    }

    private void create(String accountId, GameRef game, GameReviews.Side side) {
        GameReviews.GameReview review = reviews.review(accountId, game, side).orElse(null);
        if (review == null || review.selected() == null || review.selected().side() != side) {
            return;
        }
        List<OwnPuzzles.NewOwnPuzzle> puzzles = puzzles(review);
        if (!puzzles.isEmpty()) {
            ownPuzzles.create(accountId, puzzles);
            // The game may have been deleted since its review was read; its puzzles must not outlive it.
            if (gone(accountId, game)) {
                removal.removeGame(accountId, game);
            }
        }
    }

    /** A deleted import is not kept among the deleted games, so its game is looked for instead. */
    private boolean gone(String accountId, GameRef game) {
        return imported(game)
                ? reviews.review(accountId, game, null).isEmpty()
                : deletion.isDeleted(accountId, game);
    }

    private static boolean imported(GameRef game) {
        return game.source() == GameRef.Source.IMPORT;
    }

    private static List<OwnPuzzles.NewOwnPuzzle> puzzles(GameReviews.GameReview review) {
        CatalogGame game = review.game();
        Map<Integer, GameReviews.Ply> plies = new HashMap<>();
        for (GameReviews.Ply ply : review.plies()) {
            plies.put(ply.ply(), ply);
        }
        String eco = game.opening() == null ? null : game.opening().eco();
        String openingName = game.opening() == null ? null : game.opening().name();
        List<OwnPuzzles.NewOwnPuzzle> puzzles = new ArrayList<>();
        for (GameReviews.JudgedMove move : review.selected().moves()) {
            if ("none".equals(move.label())) {
                continue;
            }
            String previousFen = null;
            String previousMove = null;
            if (move.ply() > 1) {
                GameReviews.Ply previous = plies.get(move.ply() - 1);
                if (previous == null) {
                    continue;
                }
                previousMove = previous.uci();
                previousFen = move.ply() == 2
                        ? review.initialFen()
                        : plies.containsKey(move.ply() - 2) ? plies.get(move.ply() - 2).fen() : null;
                if (previousFen == null) {
                    continue;
                }
            }
            puzzles.add(new OwnPuzzles.NewOwnPuzzle(
                    game.ref().source().value(),
                    game.ref().id(),
                    move.ply(),
                    review.selected().versionId(),
                    move.fenBefore(),
                    previousFen,
                    previousMove,
                    move.before().isEmpty() ? List.of() : move.before().getFirst().pv(),
                    move.label(),
                    move.phase(),
                    eco,
                    openingName,
                    game.playedAt(),
                    ownTactics(move)));
        }
        return puzzles;
    }

    /** A judged move's tactic labels as Own Puzzle labels, each theme and kind once. */
    static List<OwnPuzzles.Tactic> ownTactics(GameReviews.JudgedMove move) {
        return move.tactics().stream()
                .map(tactic -> new OwnPuzzles.Tactic(tactic.theme(), tactic.kind()))
                .distinct()
                .toList();
    }
}
