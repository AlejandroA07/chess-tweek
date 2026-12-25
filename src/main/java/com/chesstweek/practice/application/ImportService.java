package com.chesstweek.practice.application;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameDeletion;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.ImportedGameArchive;
import com.chesstweek.practice.api.Imports;

/** The rules of the Imported page (docs/specs/imported-page.md). */
@Service
class ImportService implements Imports {

    private final ImportStore store;
    private final ImportedGameArchive archive;
    private final GameDeletion deletion;
    private final Clock clock = Clock.systemUTC();

    ImportService(ImportStore store, ImportedGameArchive archive, GameDeletion deletion) {
        this.store = store;
        this.archive = archive;
        this.deletion = deletion;
    }

    @Override
    public Preview preview(String text) {
        ImportText.Content content = read(text);
        int playable = (int) content.positions().stream().filter(position -> !position.solution().isEmpty()).count();
        ReadOutcome outcome = content.tooMany() ? ReadOutcome.TOO_MANY
                : content.games().isEmpty() && content.positions().isEmpty() ? ReadOutcome.EMPTY : ReadOutcome.READ;
        return new Preview(outcome, content.games().size(), content.positions().size(), playable, content.skipped());
    }

    @Override
    @Transactional
    public CreateResult create(String accountId, String title, String text) {
        if (!Imports.validTitle(title)) {
            throw new IllegalArgumentException("Import title is invalid");
        }
        // Read before the first query, so a long text holds no view of the database open meanwhile.
        ImportText.Content content = read(text);
        if (store.count(accountId) >= MAX_IMPORTS) {
            return new CreateResult(CreateOutcome.FULL, null);
        }
        if (content.tooMany()) {
            return new CreateResult(CreateOutcome.TOO_MANY, null);
        }
        if (content.games().isEmpty() && content.positions().isEmpty()) {
            return new CreateResult(CreateOutcome.EMPTY, null);
        }
        Instant now = clock.instant();
        List<ImportStore.NewPosition> positions = content.positions().stream()
                .map(position -> new ImportStore.NewPosition(
                        position.fen(), position.solution(), position.name(), position.comment()))
                .toList();
        return new CreateResult(CreateOutcome.CREATED, store.create(
                accountId, title, storeGames(accountId, content.games(), now), positions, now.toEpochMilli()));
    }

    private List<Game> storeGames(String accountId, List<ImportText.Game> read, Instant now) {
        List<GameRef> stored = archive.store(accountId, read.stream()
                .map(game -> new ImportedGameArchive.ImportedGame(
                        game.black(), game.blackRating(), game.movesSan(), whiteResult(game.result())))
                .toList(), now);
        var games = new ArrayList<Game>(stored.size());
        for (int index = 0; index < stored.size(); index++) {
            ImportText.Game game = read.get(index);
            games.add(new Game(stored.get(index).id(), game.white(), game.black(), game.whiteRating(),
                    game.blackRating(), game.event(), game.playedOn(), game.result(),
                    (game.movesSan().size() + 1) / 2));
        }
        return games;
    }

    @Override
    public List<Summary> list(String accountId) {
        return store.list(accountId);
    }

    @Override
    public Optional<Detail> detail(String accountId, long importId) {
        return store.detail(accountId, importId);
    }

    @Override
    public Optional<GameDetail> game(String accountId, String gameId) {
        return store.game(accountId, gameId);
    }

    /** Deletes the import whole or not at all: its games go one by one, each with what was made from it. */
    @Override
    @Transactional
    public DeleteOutcome delete(String accountId, long importId) {
        Detail detail = store.detail(accountId, importId).orElse(null);
        if (detail == null) {
            return DeleteOutcome.NOT_FOUND;
        }
        for (Game game : detail.games()) {
            GameDeletion.DeleteOutcome outcome =
                    deletion.delete(accountId, new GameRef(GameRef.Source.IMPORT, game.gameId()));
            if (outcome == GameDeletion.DeleteOutcome.ANALYSIS_RUNNING) {
                TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
                return DeleteOutcome.ANALYSIS_RUNNING;
            }
        }
        store.delete(accountId, importId);
        return DeleteOutcome.DELETED;
    }

    @Override
    @Transactional
    public MoveResult move(String accountId, long importId, int number, int ply, String uci) {
        ImportStore.PositionRow position = store.position(accountId, importId, number).orElse(null);
        if (position == null || ply < 0 || ply % 2 != 0 || ply >= position.solution().size()) {
            return new MoveResult(MoveOutcome.NOT_FOUND, null);
        }
        List<String> solution = position.solution();
        var game = new ChessGame(position.fen());
        if (ply > 0) {
            game.playMoves(NotationType.UCI, solution.subList(0, ply));
        }
        Move move = legal(game, uci);
        if (move == null) {
            return new MoveResult(MoveOutcome.ILLEGAL, null);
        }
        if (!uci.equals(solution.get(ply))) {
            // As in every other puzzle, any mate solves it.
            game.playMove(move);
            if (!game.isKingAttacked() || !game.getLegalMoves().isEmpty()) {
                return new MoveResult(MoveOutcome.WRONG, null);
            }
            store.progress(accountId, importId, number, Progress.SOLVED);
            return new MoveResult(MoveOutcome.SOLVED, null);
        }
        String reply = ply + 1 < solution.size() ? solution.get(ply + 1) : null;
        if (ply + 2 < solution.size()) {
            return new MoveResult(MoveOutcome.CORRECT, reply);
        }
        store.progress(accountId, importId, number, Progress.SOLVED);
        return new MoveResult(MoveOutcome.SOLVED, reply);
    }

    @Override
    @Transactional
    public Optional<List<String>> showSolution(String accountId, long importId, int number) {
        List<String> solution = store.position(accountId, importId, number)
                .map(ImportStore.PositionRow::solution).orElse(List.of());
        if (solution.isEmpty()) {
            return Optional.empty();
        }
        store.progress(accountId, importId, number, Progress.SHOWN);
        return Optional.of(solution);
    }

    @Override
    @Transactional
    public boolean markSeen(String accountId, long importId, int number) {
        boolean shownOnly = store.position(accountId, importId, number)
                .filter(position -> position.solution().isEmpty())
                .isPresent();
        if (shownOnly) {
            store.progress(accountId, importId, number, Progress.SEEN);
        }
        return shownOnly;
    }

    @Override
    @Transactional
    public boolean restart(String accountId, long importId) {
        return store.restart(accountId, importId);
    }

    private static ImportText.Content read(String text) {
        if (text == null || text.length() > MAX_TEXT) {
            throw new IllegalArgumentException("Import text is invalid");
        }
        return ImportText.read(text);
    }

    private static Move legal(ChessGame game, String uci) {
        try {
            Move move = game.getMove(NotationType.UCI, uci);
            return move != null && game.isLegalMove(move) ? move : null;
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private static CatalogGame.Result whiteResult(String result) {
        return switch (result) {
            case "1-0" -> CatalogGame.Result.WIN;
            case "0-1" -> CatalogGame.Result.LOSS;
            default -> CatalogGame.Result.DRAW;
        };
    }
}
