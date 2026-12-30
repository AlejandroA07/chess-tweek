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
                    games.reply(accountId, gameId, game.moves(), book.get(random.nextInt(book.size()))), null);
        }
        EnginePlayer.Result result = player.move(ExplorerPosition.parse(game.fen()).orElseThrow(), game.rating());
        return result.status() == EnginePlayer.Status.READY
                ? new Played(games.reply(accountId, gameId, game.moves(), result.move()), null)
                : new Played(null, result.status());
    }

    /**
     * What came of asking to end the game: its outcome, or that this was {@code refused}, or the
     * engine's status when it could not judge the position. In the last two the game goes on.
     */
    public record Ended(BotGames.Outcome outcome, boolean refused, PositionAnalysis.Status engine) {

        static Ended of(BotGames.Outcome outcome) {
            return new Ended(outcome, false, null);
        }
    }

    /**
     * Takes the game away. Where that would save a winning streak from a lost position, it is refused
     * until the owner agrees with {@code endStreak} that the streak ends. Stockfish judges the
     * position only where there is a streak to lose.
     */
    public Ended abort(String accountId, long gameId, boolean endStreak) {
        BotGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Ended.of(BotGames.Outcome.NOT_FOUND);
        }
        if (game.finished()) {
            return Ended.of(BotGames.Outcome.STALE);
        }
        if (!endStreak && game.started() && !game.casual() && hasStreak(accountId, game.rating())) {
            PositionAnalysis.Result judged = judge(game);
            if (judged.status() != PositionAnalysis.Status.READY) {
                return new Ended(null, false, judged.status());
            }
            if (behind(judged, game.ownerSide(), BotGames.LOSING_CENTIPAWNS)) {
                return new Ended(null, true, null);
            }
        }
        return Ended.of(games.abort(accountId, gameId, game.ply(), endStreak));
    }

    private boolean hasStreak(String accountId, int rating) {
        return games.records(accountId).stream().anyMatch(record -> record.rating() == rating && record.streak() > 0);
    }

    /**
     * Offers the bot a draw, on the owner's move. Stockfish agrees unless it stands better by more
     * than {@link BotGames#DRAW_CENTIPAWNS} or has a forced mate.
     */
    public Ended offerDraw(String accountId, long gameId) {
        BotGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Ended.of(BotGames.Outcome.NOT_FOUND);
        }
        if (game.finished() || !game.started() || !game.ownerToMove()) {
            return Ended.of(BotGames.Outcome.STALE);
        }
        PositionAnalysis.Result judged = judge(game);
        if (judged.status() != PositionAnalysis.Status.READY) {
            return new Ended(null, false, judged.status());
        }
        return behind(judged, game.ownerSide(), BotGames.DRAW_CENTIPAWNS + 1)
                ? new Ended(null, true, null) : Ended.of(games.agreeDraw(accountId, gameId, game.ply()));
    }

    /** The {@code move} to suggest, or why there is none: the game's outcome or the engine's status. */
    public record Hint(String move, BotGames.Outcome outcome, PositionAnalysis.Status engine) {}

    /** Stockfish's best move at full strength for the owner, on their move at {@code ply} of a casual game. */
    public Hint hint(String accountId, long gameId, int ply) {
        BotGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return new Hint(null, BotGames.Outcome.NOT_FOUND, null);
        }
        if (!game.casual()) {
            return new Hint(null, BotGames.Outcome.RATED, null);
        }
        if (game.finished() || !game.ownerToMove() || game.ply() != ply) {
            return new Hint(null, BotGames.Outcome.STALE, null);
        }
        PositionAnalysis.Result judged = judge(game);
        return judged.status() == PositionAnalysis.Status.READY
                ? new Hint(judged.moves().getFirst(), null, null) : new Hint(null, null, judged.status());
    }

    private PositionAnalysis.Result judge(BotGames.Game game) {
        return analysis.bestLine(ExplorerPosition.parse(game.fen()).orElseThrow(), MoveJudge.Depth.QUICK);
    }

    /** Whether the owner is behind by this much or faces a forced mate; the scores are White's. */
    private static boolean behind(PositionAnalysis.Result judged, BotGames.Side owner, int centipawns) {
        int side = owner == BotGames.Side.WHITE ? 1 : -1;
        return judged.mate() != null ? judged.mate() * side < 0 : judged.centipawns() * side <= -centipawns;
    }
}
