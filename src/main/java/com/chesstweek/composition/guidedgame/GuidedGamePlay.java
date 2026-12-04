package com.chesstweek.composition.guidedgame;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.chesstweek.gamereview.EnginePlayer;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.GuidedGames;
import com.chesstweek.training.OwnPuzzleTraining;
import com.chesstweek.training.ThinkingPractice;

/**
 * Plays a Guided Game with the engine: each committed owner move is judged with the playthrough's
 * quick judgement before the game records it, and Stockfish's replies are played at the game's
 * rating. The engine is reached only through the game-review module's public interfaces, so the
 * game-review and training modules stay independent. Engine work runs outside any transaction; a
 * stale or repeated request is refused by the game itself.
 */
@Component
public class GuidedGamePlay {

    private final GuidedGames games;
    private final MoveJudge judge;
    private final EnginePlayer player;
    private final OwnPuzzleTraining ownPuzzles;
    private final GameReviews reviews;

    public GuidedGamePlay(
            GuidedGames games, MoveJudge judge, EnginePlayer player, OwnPuzzleTraining ownPuzzles,
            GameReviews reviews) {
        this.games = games;
        this.judge = judge;
        this.player = player;
        this.ownPuzzles = ownPuzzles;
        this.reviews = reviews;
    }

    /**
     * Starts a game at one of the owner's wrong moves: the position of a kept (not discarded) Own
     * Puzzle, reached by the source game's moves before it, with the owner playing the side that
     * made the mistake. Empty when the Own Puzzle is not the account's, is discarded, or its game
     * is no longer stored or cannot be replayed to it.
     */
    public Optional<GuidedGames.Game> startFromMistake(String accountId, long ownPuzzleId, int rating) {
        OwnPuzzleTraining.SourceGame source = ownPuzzles.kept(accountId).stream()
                .filter(puzzle -> puzzle.id() == ownPuzzleId)
                .map(OwnPuzzleTraining.OwnPuzzle::sourceGame)
                .findFirst().orElse(null);
        GameRef ref = source == null ? null : GameRef.parse(source.source(), source.gameId()).orElse(null);
        GameReviews.GameReview review = ref == null ? null : reviews.review(accountId, ref, null).orElse(null);
        if (review == null || source.ply() < 1 || source.ply() > review.plies().size()
                || source.ply() - 1 > GuidedGames.MAX_OPENING_PLIES) {
            return Optional.empty();
        }
        GameReviews.Ply mistake = review.plies().get(source.ply() - 1);
        GuidedGames.Side side = "white".equals(mistake.color()) ? GuidedGames.Side.WHITE : GuidedGames.Side.BLACK;
        List<String> before = review.plies().subList(0, source.ply() - 1).stream()
                .map(GameReviews.Ply::uci).toList();
        try {
            return Optional.of(games.start(accountId, side, rating, review.initialFen(), before));
        } catch (IllegalArgumentException unreplayable) {
            return Optional.empty();
        }
    }

    /**
     * Why the engine could not do its part. The constants are named as in {@link MoveJudge.Status}
     * and {@link EnginePlayer.Status}, so both map by name.
     */
    public enum EngineFailure {
        NO_PROFILE,
        PROFILE_OUTDATED,
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        FAILED;

        public static EngineFailure of(Enum<?> status) {
            return valueOf(status.name());
        }
    }

    /**
     * Exactly one of the game's outcome, or the engine's failure before the game was asked.
     * {@code finding} is the Game Review's finding for a committed move, for its coach card; it
     * is not stored, and is null for anything but a committed move.
     */
    public record Played(GuidedGames.Outcome outcome, EngineFailure failure, GameReviews.JudgedMove finding) {

        public Played {
            if ((outcome == null) == (failure == null)) {
                throw new IllegalArgumentException("Either an outcome or an engine failure");
            }
        }

        static Played failed(EngineFailure failure) {
            return new Played(null, failure, null);
        }

        static Played game(GuidedGames.Outcome outcome) {
            return new Played(outcome, null, null);
        }
    }

    /** Judges the owner's move at {@code ply} and records it for Keep or Retry. */
    public Played commit(
            String accountId, long gameId, int ply, ThinkingPractice.HelpLevel helpLevel,
            ThinkingPractice.Response response) {
        GuidedGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Played.game(GuidedGames.Outcome.NOT_FOUND);
        }
        if (game.phase() != GuidedGames.Phase.OWNER_TO_MOVE || game.ply() != ply) {
            return Played.game(GuidedGames.Outcome.STALE);
        }
        if (response == null || response.moveNotSure() || response.move() == null) {
            return Played.game(GuidedGames.Outcome.INVALID);
        }
        ExplorerPosition before = ExplorerPosition.parse(game.fen()).orElseThrow();
        ExplorerLine played = ExplorerLine.play(before, List.of(response.move())).orElse(null);
        if (played == null) {
            return Played.game(GuidedGames.Outcome.ILLEGAL_MOVE);
        }
        MoveJudge.Previous previous = game.previousFen() == null ? null
                : new MoveJudge.Previous(ExplorerPosition.parse(game.previousFen()).orElseThrow(), game.lastMove());
        MoveJudge.Result result = judge.judge(
                before, played.steps().getFirst().uci(), MoveJudge.Depth.QUICK, previous);
        if (result.status() != MoveJudge.Status.READY) {
            return Played.failed(EngineFailure.of(result.status()));
        }
        GuidedGames.Review review = review(result.judgement(), before, played.end());
        if (review == null) {
            return Played.failed(EngineFailure.FAILED);
        }
        GuidedGames.Outcome outcome = games.propose(accountId, gameId, ply, helpLevel, response, review);
        return outcome == GuidedGames.Outcome.DONE
                ? new Played(outcome, null, result.judgement().review())
                : Played.game(outcome);
    }

    /** Plays Stockfish's move at {@code ply} at the game's rating. */
    public Played reply(String accountId, long gameId, int ply) {
        GuidedGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Played.game(GuidedGames.Outcome.NOT_FOUND);
        }
        if (game.phase() != GuidedGames.Phase.ENGINE_TO_MOVE || game.ply() != ply) {
            return Played.game(GuidedGames.Outcome.STALE);
        }
        EnginePlayer.Result result = player.move(ExplorerPosition.parse(game.fen()).orElseThrow(), game.rating());
        if (result.status() != EnginePlayer.Status.READY) {
            return Played.failed(EngineFailure.of(result.status()));
        }
        return Played.game(games.reply(accountId, gameId, ply, result.move()));
    }

    /**
     * The judgement as a review; engine output is untrusted, so each line keeps only its legal
     * prefix, at most {@link GuidedGames#MAX_LINE_MOVES} moves. Null when no usable line remains.
     */
    static GuidedGames.Review review(MoveJudge.Judgement judgement, ExplorerPosition before, ExplorerPosition after) {
        List<String> bestLine = legalPrefix(before, judgement.bestLine());
        List<String> answerLine = legalPrefix(after, judgement.answerLine());
        if (bestLine.isEmpty() || answerLine.isEmpty() == after.hasLegalMove()) {
            return null;
        }
        return new GuidedGames.Review(
                judgement.label().name().toLowerCase(Locale.ROOT),
                judgement.mateEvent().name().toLowerCase(Locale.ROOT),
                Math.max(0, Math.min(100, judgement.lossPercentagePoints())),
                judgement.whiteExpectedBefore(),
                judgement.whiteExpectedAfter(),
                bestLine,
                answerLine);
    }

    private static List<String> legalPrefix(ExplorerPosition start, List<String> line) {
        List<String> legal = new ArrayList<>();
        for (String move : line) {
            if (legal.size() == GuidedGames.MAX_LINE_MOVES) {
                break;
            }
            List<String> next = new ArrayList<>(legal);
            next.add(move);
            ExplorerLine played = ExplorerLine.play(start, next).orElse(null);
            if (played == null) {
                break;
            }
            legal.add(played.steps().getLast().uci());
        }
        return List.copyOf(legal);
    }
}
