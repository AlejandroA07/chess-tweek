package com.chesstweek.practice.application;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.random.RandomGenerator;
import java.util.regex.Pattern;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;
import io.github.wolfraam.chessgame.result.ChessGameResult;
import io.github.wolfraam.chessgame.result.ChessGameResultType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.BotGameArchive;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.application.BotGameStore.GameRow;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/** The rules of a bot game: its sides, openings, clocks, and ends (docs/specs/bot-games.md). */
@Service
class BotGameService implements BotGames {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    private final BotGameStore store;
    private final BotOpenings openings;
    private final BotGameArchive archive;
    private final Clock clock;
    private final RandomGenerator random;

    @Autowired
    BotGameService(BotGameStore store, BotOpenings openings, BotGameArchive archive) {
        this(store, openings, archive, Clock.systemUTC(), new SecureRandom());
    }

    BotGameService(BotGameStore store, BotOpenings openings, BotGameArchive archive, Clock clock, RandomGenerator random) {
        this.store = store;
        this.openings = openings;
        this.archive = archive;
        this.clock = clock;
        this.random = random;
    }

    @Override
    public Optional<Game> latest(String accountId) {
        requireAccount(accountId);
        return store.latest(accountId).map(this::view);
    }

    @Override
    public Optional<Game> game(String accountId, long gameId) {
        requireAccount(accountId);
        return store.game(accountId, gameId).map(this::view);
    }

    @Override
    public List<RatingRecord> records(String accountId) {
        requireAccount(accountId);
        return store.records(accountId);
    }

    @Override
    public List<NamedOpening> searchOpenings(String text) {
        return BotOpenings.search(text);
    }

    @Override
    public Optional<Side> openingSide(String name) {
        return BotOpenings.side(name);
    }

    @Override
    @Transactional
    public Started start(String accountId, int rating, int minutes, boolean timed, Side side,
            List<Opening> chosen, boolean casual) {
        requireAccount(accountId);
        if (!EnginePlayer.isStep(rating) || minutes < 1 || minutes > MAX_MINUTES || chosen.size() > MAX_OPENINGS
                || (casual && timed)) {
            throw new IllegalArgumentException("Rating, minutes, openings, or clock are invalid");
        }
        GameRow latest = store.latest(accountId).orElse(null);
        boolean waiting = latest != null && latest.ending() == null && !latest.ownerHasMoved();
        // A game whose time ran out while nobody looked is over, so it does not hold up the next.
        if (latest != null && latest.ending() == null && !waiting && !finishIfTimeIsUp(accountId, latest)) {
            return new Started(StartOutcome.IN_PROGRESS, null);
        }
        List<Side> botSides = new ArrayList<>();
        for (Opening opening : chosen) {
            Side botSide = openings.book(accountId, opening).map(BotOpenings.Book::botSide).orElse(null);
            if (botSide == null) {
                return new Started(opening.name() == null
                        ? StartOutcome.REPERTOIRE_NOT_FOUND : StartOutcome.OPENING_NOT_FOUND, null);
            }
            botSides.add(botSide);
        }
        Integer position = chosen.isEmpty() ? null : random.nextInt(chosen.size());
        Side ownerSide = position == null ? Objects.requireNonNull(side) : botSides.get(position).opposite();
        // Replaced only now, so a refused opening leaves the waiting game as it was.
        if (waiting && !store.cancel(accountId, latest)) {
            return new Started(StartOutcome.IN_PROGRESS, null);
        }
        long id = store.start(accountId, ownerSide, rating, minutes, timed, chosen, position, casual, now());
        return new Started(StartOutcome.STARTED, game(accountId, id).orElseThrow());
    }

    @Override
    @Transactional
    public Outcome move(String accountId, long gameId, int ply, String uci) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() != null || !row.ownerToMove() || row.ply() != ply) {
            return Outcome.STALE;
        }
        if (finishIfTimeIsUp(accountId, row)) {
            return Outcome.DONE;
        }
        return play(accountId, row, uci, ownerMs(row), null);
    }

    @Override
    public List<String> bookMoves(String accountId, long gameId) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElseThrow();
        return row.opening()
                // A repertoire deleted during the game has no moves left to follow.
                .flatMap(opening -> openings.book(accountId, opening))
                .map(book -> book.at(ExplorerPosition.of(board(row.moves()))))
                .orElse(List.of());
    }

    @Override
    @Transactional
    public Outcome reply(String accountId, long gameId, List<String> moves, String uci) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() != null || row.ownerToMove() || !row.moves().equals(moves)) {
            return Outcome.STALE;
        }
        return play(accountId, row, uci, row.ownerMs(), row.timed() && row.ownerHasMoved() ? now() : null);
    }

    @Override
    @Transactional
    public Outcome takeBack(String accountId, long gameId, int ply) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (!row.casual()) {
            return Outcome.RATED;
        }
        if (row.ending() != null || row.ply() != ply || !row.ownerToMove() || !row.ownerHasMoved()) {
            return Outcome.STALE;
        }
        return store.takeBack(accountId, row, 2) ? Outcome.DONE : Outcome.STALE;
    }

    @Override
    @Transactional
    public Outcome resign(String accountId, long gameId) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() != null) {
            return Outcome.STALE;
        }
        if (!row.ownerHasMoved()) {
            return store.cancel(accountId, row) ? Outcome.CANCELLED : Outcome.STALE;
        }
        if (!finishIfTimeIsUp(accountId, row)) {
            finish(accountId, row, ownerMs(row), Ending.RESIGNATION, Result.LOSS);
        }
        return Outcome.DONE;
    }

    @Override
    @Transactional
    public Outcome agreeDraw(String accountId, long gameId, int ply) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() != null || row.ply() != ply || !row.ownerToMove() || !row.ownerHasMoved()) {
            return Outcome.STALE;
        }
        if (!finishIfTimeIsUp(accountId, row)) {
            finish(accountId, row, ownerMs(row), Ending.AGREEMENT, Result.DRAW);
        }
        return Outcome.DONE;
    }

    @Override
    @Transactional
    public Outcome abort(String accountId, long gameId, int ply, boolean endsStreak) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() != null || row.ply() != ply) {
            return Outcome.STALE;
        }
        // A game already lost on time cannot be taken back.
        if (finishIfTimeIsUp(accountId, row)) {
            return Outcome.DONE;
        }
        if (!store.cancel(accountId, row)) {
            return Outcome.STALE;
        }
        if (endsStreak && row.ownerHasMoved() && !row.casual()) {
            store.endStreak(accountId, row.rating());
        }
        return Outcome.CANCELLED;
    }

    @Override
    @Transactional
    public Outcome checkClock(String accountId, long gameId) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (row.ending() == null) {
            finishIfTimeIsUp(accountId, row);
        }
        return Outcome.DONE;
    }

    private Outcome play(String accountId, GameRow row, String uci, long ownerMs, Long ownerSince) {
        ChessGame board = board(row.moves());
        ExplorerLine played = ExplorerLine.play(ExplorerPosition.of(board), List.of(uci)).orElse(null);
        if (played == null) {
            return Outcome.ILLEGAL_MOVE;
        }
        String move = played.steps().getFirst().uci();
        // The game starts with the owner's first move, however long it stood ready.
        long startedAt = row.ownerHasMoved() ? row.startedAt() : now();
        if (!store.addMove(accountId, row, move, ownerMs, ownerSince, startedAt)) {
            return Outcome.STALE;
        }
        play(board, move);
        ChessGameResult result = board.getGameResult();
        GameRow after = store.game(accountId, row.id()).orElseThrow();
        if (result != null) {
            finish(accountId, after, ownerMs, ending(result), result(result.chessGameResultType, row.ownerSide()));
        } else if (after.ply() >= MAX_PLIES) {
            finish(accountId, after, ownerMs, Ending.MOVE_LIMIT, Result.DRAW);
        }
        return Outcome.DONE;
    }

    /**
     * Ends the game when the owner's time has run out: a loss, or a draw when the bot has only its
     * king left and so could never mate.
     */
    private boolean finishIfTimeIsUp(String accountId, GameRow row) {
        if (row.ownerSince() == null || ownerMs(row) > 0) {
            return false;
        }
        finish(accountId, row, 0, Ending.TIMEOUT,
                onlyKing(row, row.ownerSide().opposite()) ? Result.DRAW : Result.LOSS);
        return true;
    }

    /** Stores the game in Games and counts its result, or none of it when the game has moved on. */
    private void finish(String accountId, GameRow row, long ownerMs, Ending ending, Result result) {
        long now = now();
        GameRef stored = archive.store(accountId, new BotGameArchive.FinishedGame(
                row.ownerSide() == Side.WHITE ? CatalogGame.Color.WHITE : CatalogGame.Color.BLACK,
                row.rating() == EnginePlayer.FULL_STRENGTH ? null : row.rating(),
                !row.casual(),
                row.timed() ? row.minutes() * 60 : null,
                row.moves(),
                row.timed() ? row.clocks() : List.of(),
                status(ending),
                CatalogGame.Result.valueOf(result.name()),
                Instant.ofEpochMilli(row.startedAt()),
                Instant.ofEpochMilli(Math.max(now, row.startedAt()))));
        if (!store.finish(accountId, row, ownerMs, ending, result, stored.id(), now)) {
            throw new IllegalStateException("The game moved on while it was finishing");
        }
        // A casual game is no test of the rating, won or lost.
        if (!row.casual()) {
            store.count(accountId, row.rating(), result, now);
        }
    }

    private static CatalogGame.Status status(Ending ending) {
        return switch (ending) {
            case CHECKMATE -> CatalogGame.Status.MATE;
            case STALEMATE -> CatalogGame.Status.STALEMATE;
            case RESIGNATION -> CatalogGame.Status.RESIGN;
            case TIMEOUT -> CatalogGame.Status.OUT_OF_TIME;
            case INSUFFICIENT_MATERIAL, THREEFOLD_REPETITION, FIFTY_MOVE_RULE, MOVE_LIMIT, AGREEMENT ->
                    CatalogGame.Status.DRAW;
        };
    }

    private static Result result(ChessGameResultType type, Side ownerSide) {
        return switch (type) {
            case WHITE_WINS -> ownerSide == Side.WHITE ? Result.WIN : Result.LOSS;
            case BLACK_WINS -> ownerSide == Side.BLACK ? Result.WIN : Result.LOSS;
            case DRAW -> Result.DRAW;
        };
    }

    private static Ending ending(ChessGameResult result) {
        if (result.chessGameResultType != ChessGameResultType.DRAW) {
            return Ending.CHECKMATE;
        }
        return switch (result.drawType) {
            case STALE_MATE -> Ending.STALEMATE;
            case INSUFFICIENT_MATERIAL -> Ending.INSUFFICIENT_MATERIAL;
            case THREEFOLD_REPETITION -> Ending.THREEFOLD_REPETITION;
            case FIFTY_MOVE_RULE -> Ending.FIFTY_MOVE_RULE;
        };
    }

    private static boolean onlyKing(GameRow row, Side side) {
        ChessGame board = board(row.moves());
        for (Square square : board.getOccupiedSquares()) {
            Piece piece = board.getPiece(square);
            if (piece.side.name().equals(side.name()) && piece.pieceType != PieceType.KING) {
                return false;
            }
        }
        return true;
    }

    /** The whole game replayed, so the board knows repetitions and the fifty-move count. */
    private static ChessGame board(List<String> moves) {
        ChessGame board = new ChessGame();
        moves.forEach(move -> play(board, move));
        return board;
    }

    private static void play(ChessGame board, String uci) {
        Move move = board.getMove(NotationType.UCI, uci);
        board.playMove(move);
    }

    /** The owner's time left now. */
    private long ownerMs(GameRow row) {
        return row.ownerSince() == null
                ? row.ownerMs() : Math.max(0, row.ownerMs() - Math.max(0, now() - row.ownerSince()));
    }

    private Game view(GameRow row) {
        ChessGame board = new ChessGame();
        List<String> sans = new ArrayList<>();
        List<String> positions = new ArrayList<>(List.of(ExplorerPosition.of(board).fen()));
        for (String uci : row.moves()) {
            sans.add(board.getNotation(NotationType.SAN, board.getMove(NotationType.UCI, uci)));
            play(board, uci);
            positions.add(ExplorerPosition.of(board).fen());
        }
        return new Game(
                row.id(),
                row.ownerSide(),
                row.rating(),
                row.minutes(),
                row.timed(),
                row.openings(),
                row.moves(),
                sans,
                positions,
                row.ending() == null && row.ownerToMove(),
                ownerMs(row),
                row.ownerSince() != null,
                row.casual(),
                row.ending(),
                row.result(),
                row.storedGameId() == null ? null : new GameRef(GameRef.Source.BOT, row.storedGameId()));
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Account ID is invalid");
        }
    }

    private long now() {
        return clock.instant().toEpochMilli();
    }
}
