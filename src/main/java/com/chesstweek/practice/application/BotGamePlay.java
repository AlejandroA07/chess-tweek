package com.chesstweek.practice.application;

import java.security.SecureRandom;
import java.util.List;
import java.util.random.RandomGenerator;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Makes the bot's moves: one of its opening's moves while the game is in that line, and otherwise
 * Stockfish's at the chosen rating (docs/specs/bot-games.md, decision 13). The engine works outside
 * any transaction. The owner's clock stands still meanwhile, and the bot has none.
 */
@Component
public class BotGamePlay {

    private final BotGames games;
    private final EnginePlayer player;
    private final PositionAnalysis analysis;
    private final RandomGenerator random;

    @Autowired
    public BotGamePlay(BotGames games, EnginePlayer player, PositionAnalysis analysis) {
        this(games, player, analysis, new SecureRandom());
    }

    public BotGamePlay(BotGames games, EnginePlayer player, PositionAnalysis analysis, RandomGenerator random) {
        this.games = games;
        this.player = player;
        this.analysis = analysis;
        this.random = random;
    }

    /** The game's outcome, or the engine's status when it gave no move; exactly one is present. */
    public record Played(BotGames.Outcome outcome, EnginePlayer.Status engine) {}

    public Played reply(String accountId, long gameId, int ply) {
        BotGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return new Played(BotGames.Outcome.NOT_FOUND, null);
        }
        if (game.finished() || game.ownerToMove() || game.ply() != ply) {
            return new Played(BotGames.Outcome.STALE, null);
        }
        List<String> book = games.bookMoves(accountId, gameId);
        if (!book.isEmpty()) {
            return new Played(
                    games.reply(accountId, gameId, ply, book.get(random.nextInt(book.size()))), null);
        }
        EnginePlayer.Result result = player.move(ExplorerPosition.parse(game.fen()).orElseThrow(), game.rating());
        return result.status() == EnginePlayer.Status.READY
                ? new Played(games.reply(accountId, gameId, ply, result.move()), null)
                : new Played(null, result.status());
    }

    /**
     * What came of an abort: the game's outcome, or that the owner is {@code losing}, or the engine's
     * status when it could not judge the position. In the last two the game goes on.
     */
    public record Aborted(BotGames.Outcome outcome, boolean losing, PositionAnalysis.Status engine) {

        static Aborted of(BotGames.Outcome outcome) {
            return new Aborted(outcome, false, null);
        }
    }

    /**
     * Takes the game away. Where that would save a winning streak from a lost position, it is refused
     * until the owner agrees with {@code endStreak} that the streak ends. Stockfish judges the
     * position only where there is a streak to lose.
     */
    public Aborted abort(String accountId, long gameId, boolean endStreak) {
        BotGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Aborted.of(BotGames.Outcome.NOT_FOUND);
        }
        if (game.finished()) {
            return Aborted.of(BotGames.Outcome.STALE);
        }
        if (!endStreak && game.started() && !game.commonMoves() && hasStreak(accountId, game.rating())) {
            PositionAnalysis.Result judged = analysis.bestLine(
                    ExplorerPosition.parse(game.fen()).orElseThrow(), MoveJudge.Depth.QUICK);
            if (judged.status() != PositionAnalysis.Status.READY) {
                return new Aborted(null, false, judged.status());
            }
            if (losing(judged, game.ownerSide())) {
                return new Aborted(null, true, null);
            }
        }
        return Aborted.of(games.abort(accountId, gameId, game.ply(), endStreak));
    }

    private boolean hasStreak(String accountId, int rating) {
        return games.records(accountId).stream().anyMatch(record -> record.rating() == rating && record.streak() > 0);
    }

    /** Whether the owner is far behind or faces a forced mate; the scores are White's. */
    private static boolean losing(PositionAnalysis.Result judged, BotGames.Side owner) {
        int side = owner == BotGames.Side.WHITE ? 1 : -1;
        return judged.mate() != null
                ? judged.mate() * side < 0 : judged.centipawns() * side <= -BotGames.LOSING_CENTIPAWNS;
    }
}
