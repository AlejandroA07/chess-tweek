package com.chesstweek.practice.application;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;
import java.util.random.RandomGenerator;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Makes the bot's moves: one of its opening's moves while the game is in that line, and otherwise
 * Stockfish's at the chosen rating (docs/specs/bot-games.md, decision 13). The engine works outside
 * any transaction, and only the time of a search that gave a move comes off the bot's clock, so
 * waiting for another engine task costs neither side.
 */
@Component
public class BotGamePlay {

    private final BotGames games;
    private final EnginePlayer player;
    private final RandomGenerator random;

    @Autowired
    public BotGamePlay(BotGames games, EnginePlayer player) {
        this(games, player, new SecureRandom());
    }

    public BotGamePlay(BotGames games, EnginePlayer player, RandomGenerator random) {
        this.games = games;
        this.player = player;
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
                    games.reply(accountId, gameId, ply, book.get(random.nextInt(book.size())), 0), null);
        }
        long before = System.nanoTime();
        EnginePlayer.Result result = player.move(ExplorerPosition.parse(game.fen()).orElseThrow(), game.rating());
        long thinkingMs = Duration.ofNanos(System.nanoTime() - before).toMillis();
        return result.status() == EnginePlayer.Status.READY
                ? new Played(games.reply(accountId, gameId, ply, result.move(), thinkingMs), null)
                : new Played(null, result.status());
    }
}
