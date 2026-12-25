package com.chesstweek.games.application;

import java.security.SecureRandom;
import java.util.List;
import java.util.stream.Collectors;

import io.github.wolfraam.chessgame.ChessGame;
import org.springframework.stereotype.Service;

import com.chesstweek.games.api.BotGameArchive;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;

/** Turns a finished bot game into a stored game: unrated, against a player titled BOT. */
@Service
class BotGameArchiveService implements BotGameArchive {

    private static final String ID_SYMBOLS = "abcdefghijklmnopqrstuvwxyz0123456789";
    private static final int ID_LENGTH = 16;

    private final GameCatalogStore store;
    private final SecureRandom random = new SecureRandom();

    BotGameArchiveService(GameCatalogStore store) {
        this.store = store;
    }

    @Override
    public GameRef store(String accountId, FinishedGame game) {
        List<ExplorerLine.Step> steps = steps(game.movesUci());
        GameRef ref = new GameRef(GameRef.Source.BOT, newId());
        store.save(accountId, List.of(new CatalogGame(
                ref,
                game.startedAt(),
                game.finishedAt(),
                game.status(),
                game.ownerResult(),
                game.ownerColor(),
                null,
                null,
                new CatalogGame.Opponent(
                        CatalogGame.OpponentKind.USER,
                        "stockfish",
                        game.rating() == null ? "Stockfish, full strength" : "Stockfish",
                        game.rating(),
                        "BOT",
                        null),
                speed(game.initialSeconds()),
                false,
                CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(game.initialSeconds(), 0, null),
                opening(steps),
                null,
                steps.stream().map(ExplorerLine.Step::san).collect(Collectors.joining(" ")),
                null,
                game.clocks(),
                true)), game.finishedAt());
        return ref;
    }

    /** The moves replayed in parts, because one line holds at most {@link ExplorerLine#MAX_MOVES}. */
    private static List<ExplorerLine.Step> steps(List<String> moves) {
        var steps = new java.util.ArrayList<ExplorerLine.Step>(moves.size());
        ExplorerPosition position = ExplorerPosition.of(new ChessGame());
        for (int from = 0; from < moves.size(); from += ExplorerLine.MAX_MOVES) {
            ExplorerLine line = ExplorerLine.play(
                            position, moves.subList(from, Math.min(moves.size(), from + ExplorerLine.MAX_MOVES)))
                    .orElseThrow(() -> new IllegalArgumentException("Game moves are not legal"));
            steps.addAll(line.steps());
            position = line.end();
        }
        return steps;
    }

    /** The deepest position of the game the opening table names. */
    private static CatalogGame.Opening opening(List<ExplorerLine.Step> steps) {
        OpeningTable table = OpeningTable.bundled();
        for (int ply = Math.min(steps.size(), table.deepestPly()); ply > 0; ply--) {
            var named = table.at(steps.get(ply - 1).position());
            if (named.isPresent()) {
                return new CatalogGame.Opening(named.get().eco(), named.get().name(), ply);
            }
        }
        return null;
    }

    /** Lichess's limits for a game without increment. */
    private static CatalogGame.Speed speed(int initialSeconds) {
        if (initialSeconds < 180) {
            return CatalogGame.Speed.BULLET;
        }
        if (initialSeconds < 480) {
            return CatalogGame.Speed.BLITZ;
        }
        return initialSeconds < 1500 ? CatalogGame.Speed.RAPID : CatalogGame.Speed.CLASSICAL;
    }

    private String newId() {
        return random.ints(ID_LENGTH, 0, ID_SYMBOLS.length())
                .mapToObj(index -> String.valueOf(ID_SYMBOLS.charAt(index)))
                .collect(Collectors.joining());
    }
}
