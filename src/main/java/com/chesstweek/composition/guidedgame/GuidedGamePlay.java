package com.chesstweek.composition.guidedgame;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.springframework.stereotype.Component;

import com.chesstweek.gamereview.EnginePlayer;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.GuidedGames;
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

    public GuidedGamePlay(GuidedGames games, MoveJudge judge, EnginePlayer player) {
        this.games = games;
        this.judge = judge;
        this.player = player;
    }

    /** What the engine could do: {@code READY} when it did its part. */
    public enum Engine {
        READY,
        NO_PROFILE,
        PROFILE_OUTDATED,
        BUSY,
        UNAVAILABLE,
        FAILED
    }

    /** The game's outcome, or the engine's failure when the engine could not do its part. */
    public record Played(GuidedGames.Outcome outcome, Engine engine) {

        static Played engine(Engine engine) {
            return new Played(null, engine);
        }

        static Played game(GuidedGames.Outcome outcome) {
            return new Played(outcome, Engine.READY);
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
            return Played.engine(engine(result.status()));
        }
        GuidedGames.Review review = review(result.judgement(), before, played.end());
        if (review == null) {
            return Played.engine(Engine.FAILED);
        }
        return Played.game(games.propose(accountId, gameId, ply, helpLevel, response, review));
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
            return Played.engine(switch (result.status()) {
                case NO_PROFILE -> Engine.NO_PROFILE;
                case PROFILE_OUTDATED -> Engine.PROFILE_OUTDATED;
                case ENGINE_BUSY -> Engine.BUSY;
                case ENGINE_UNAVAILABLE -> Engine.UNAVAILABLE;
                case READY, FAILED -> Engine.FAILED;
            });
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

    private static Engine engine(MoveJudge.Status status) {
        return switch (status) {
            case NO_PROFILE -> Engine.NO_PROFILE;
            case PROFILE_OUTDATED -> Engine.PROFILE_OUTDATED;
            case ENGINE_BUSY -> Engine.BUSY;
            case ENGINE_UNAVAILABLE -> Engine.UNAVAILABLE;
            case READY, FAILED -> Engine.FAILED;
        };
    }
}
