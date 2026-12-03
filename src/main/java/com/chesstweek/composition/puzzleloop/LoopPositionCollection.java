package com.chesstweek.composition.puzzleloop;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import com.chesstweek.gamereview.AnalysisCompletionListener;
import com.chesstweek.gamereview.AnalyzedGames;
import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.training.PuzzleLoopPositions;

/**
 * Collects Puzzle Loop positions from the owner's moves of every My Moves analysis: each
 * inaccuracy, mistake, and blunder (the moves Own Puzzles come from) and each ordinary move.
 * New analyses are collected when they complete; at startup, games analyzed before the current
 * {@link #RULES_VERSION} are collected once. It reads only the public game review, so the
 * game-review and training modules stay independent, and nothing is reanalyzed.
 *
 * <p>An ordinary move is one with no label, no tactic label, no mate event, and no only-move
 * signal, played past the opening from a position neither side has decided (the mover's expected
 * score is 15% to 85%), after an opponent move that gave away less than an inaccuracy. That last
 * rule leaves out positions where the opponent's error handed the owner a tactic that the owner
 * then found, which carry no tactic label because nothing was missed.
 *
 * <p>The checked answers are the stored engine lines that score less than an inaccuracy below
 * the best line, and an ordinary move's own played move.
 */
@Component
public class LoopPositionCollection implements AnalysisCompletionListener, ApplicationRunner {

    /** Raise when a change to these rules should collect every analyzed game again. */
    public static final int RULES_VERSION = 1;

    /**
     * The mover's expected score, 0 to 2000, must lie in this band (15% to 85%) for an ordinary
     * move: outside it one side has already decided the game.
     */
    static final int UNDECIDED_FROM = 300;
    static final int UNDECIDED_TO = 1_700;

    private static final Logger LOGGER = LoggerFactory.getLogger(LoopPositionCollection.class);

    private final GameReviews reviews;
    private final AnalyzedGames analyzedGames;
    private final PuzzleLoopPositions positions;

    LoopPositionCollection(GameReviews reviews, AnalyzedGames analyzedGames, PuzzleLoopPositions positions) {
        this.reviews = reviews;
        this.analyzedGames = analyzedGames;
        this.positions = positions;
    }

    @Override
    public void completed(String accountId, GameRef game, GameAnalysis.Perspective perspective) {
        if (perspective == GameAnalysis.Perspective.OPPONENT_MOVES) {
            return;
        }
        collect(accountId, game);
    }

    @Override
    public void run(ApplicationArguments arguments) {
        try {
            if (positions.rulesVersion() >= RULES_VERSION) {
                return;
            }
            Result result = collectAll();
            if (result.failedGames() == 0) {
                positions.recordRulesVersion(RULES_VERSION);
            }
            LOGGER.info("Collected Puzzle Loop positions for rules version {}: {} new, {} games failed",
                    RULES_VERSION, result.stored(), result.failedGames());
        } catch (RuntimeException exception) {
            // Missing loop positions only shrink a practice pool; they must never stop the start.
            LOGGER.warn("Could not collect Puzzle Loop positions: {}", exception.getClass().getSimpleName());
        }
    }

    /** How many positions were new, and how many games could not be collected. */
    record Result(int stored, int failedGames) {}

    /** Collects every analyzed game, whatever version is recorded. */
    Result collectAll() {
        int stored = 0;
        int failed = 0;
        for (AnalyzedGames.AnalyzedGame analyzed : analyzedGames.withMyMoves()) {
            try {
                stored += collect(analyzed.accountId(), analyzed.game());
            } catch (RuntimeException exception) {
                failed++;
                LOGGER.warn("Could not collect the Puzzle Loop positions of one game: {}",
                        exception.getClass().getSimpleName());
            }
        }
        return new Result(stored, failed);
    }

    private int collect(String accountId, GameRef game) {
        GameReviews.GameReview review = reviews.review(accountId, game, GameReviews.Side.MY_MOVES).orElse(null);
        if (review == null || review.selected() == null
                || review.selected().side() != GameReviews.Side.MY_MOVES) {
            return 0;
        }
        List<PuzzleLoopPositions.NewGamePosition> found = positions(review);
        return found.isEmpty() ? 0 : positions.collect(accountId, found);
    }

    static List<PuzzleLoopPositions.NewGamePosition> positions(GameReviews.GameReview review) {
        CatalogGame game = review.game();
        Map<Integer, GameReviews.Ply> plies = new HashMap<>();
        for (GameReviews.Ply ply : review.plies()) {
            plies.put(ply.ply(), ply);
        }
        Map<Integer, Integer> whiteExpected = new HashMap<>();
        for (GameReviews.PositionEvaluation evaluation : review.selected().evaluations()) {
            whiteExpected.put(evaluation.index(), evaluation.whiteExpected());
        }
        String openingName = game.opening() == null ? null : game.opening().name();
        List<PuzzleLoopPositions.NewGamePosition> found = new ArrayList<>();
        for (GameReviews.JudgedMove move : review.selected().moves()) {
            if (move.ply() < 2 || move.before().isEmpty()) {
                continue;
            }
            GameReviews.Ply previous = plies.get(move.ply() - 1);
            String previousFen = move.ply() == 2
                    ? review.initialFen()
                    : plies.containsKey(move.ply() - 2) ? plies.get(move.ply() - 2).fen() : null;
            if (previous == null || previousFen == null) {
                continue;
            }
            PuzzleLoopPositions.Kind kind = kind(move, whiteExpected);
            if (kind == null) {
                continue;
            }
            List<String> reference = move.before().getFirst().pv().stream()
                    .limit(PuzzleLoopPositions.MAX_LINE_MOVES)
                    .toList();
            found.add(new PuzzleLoopPositions.NewGamePosition(
                    game.ref().source().value(),
                    game.ref().id(),
                    move.ply(),
                    review.selected().versionId(),
                    kind,
                    move.label(),
                    move.phase(),
                    openingName,
                    previousFen,
                    previous.uci(),
                    move.fenBefore(),
                    accepted(move, kind),
                    reference,
                    game.playedAt()));
        }
        return found;
    }

    /** The move's kind, or null when it is neither an error nor an ordinary move. */
    static PuzzleLoopPositions.Kind kind(GameReviews.JudgedMove move, Map<Integer, Integer> whiteExpected) {
        if (!"none".equals(move.label())) {
            return PuzzleLoopPositions.Kind.OWN_PUZZLE;
        }
        if (!"none".equals(move.mateEvent()) || !"none".equals(move.afterTerminal())
                || !move.tactics().isEmpty() || move.onlyMove() != null || move.positional() != null
                || "opening".equals(move.phase())) {
            return null;
        }
        int best = expected(move.before().getFirst());
        if (best < UNDECIDED_FROM || best > UNDECIDED_TO) {
            return null;
        }
        // Position indexes: the owner's move at ply p is played from index p - 1, and the
        // opponent's move into it from index p - 2.
        Integer beforeOpponent = whiteExpected.get(move.ply() - 2);
        Integer afterOpponent = whiteExpected.get(move.ply() - 1);
        if (beforeOpponent == null || afterOpponent == null) {
            return null;
        }
        boolean ownerIsWhite = move.ply() % 2 == 1;
        int gain = ownerIsWhite ? afterOpponent - beforeOpponent : beforeOpponent - afterOpponent;
        return gain < GameReviews.INACCURACY_LOSS ? PuzzleLoopPositions.Kind.ORDINARY : null;
    }

    /** The best line's move first, then each other line close enough to it, then an ordinary played move. */
    static List<String> accepted(GameReviews.JudgedMove move, PuzzleLoopPositions.Kind kind) {
        int best = expected(move.before().getFirst());
        Set<String> accepted = new LinkedHashSet<>();
        for (GameReviews.Line line : move.before()) {
            if (best - expected(line) < GameReviews.INACCURACY_LOSS && !line.pv().isEmpty()) {
                accepted.add(line.pv().getFirst());
            }
        }
        if (kind == PuzzleLoopPositions.Kind.OWN_PUZZLE) {
            accepted.remove(move.uci());
        } else {
            accepted.add(move.uci());
        }
        return accepted.stream().limit(PuzzleLoopPositions.MAX_LINE_MOVES).toList();
    }

    /** A line's expected score for the side to move, 0 to 2000. */
    private static int expected(GameReviews.Line line) {
        return 2 * line.win() + line.draw();
    }
}
