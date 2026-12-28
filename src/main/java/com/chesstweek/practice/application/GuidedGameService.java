package com.chesstweek.practice.application;

import java.time.Clock;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.practice.api.GuidedGames.Answer;
import com.chesstweek.practice.api.GuidedGames.HelpLevel;
import com.chesstweek.practice.api.GuidedGames.Response;
import com.chesstweek.practice.api.GuidedGames.Step;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.practice.application.GuidedGameStore.AttemptRow;
import com.chesstweek.practice.application.GuidedGameStore.GameRow;
import com.chesstweek.practice.application.GuidedGameStore.MoveRow;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.notation.NotationType;
import io.github.wolfraam.chessgame.result.ChessGameResult;
import io.github.wolfraam.chessgame.result.ChessGameResultType;

@Service
public class GuidedGameService implements GuidedGames {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final Set<String> LABELS = Set.of("none", "inaccuracy", "mistake", "blunder");
    private static final Set<String> MATE_EVENTS = Set.of("none", "missed_mate", "allowed_mate");
    private static final String START_FEN = ChessGame.STANDARD_INITIAL_FEN;

    private final GuidedGameStore store;
    private final Clock clock;

    @Autowired
    public GuidedGameService(GuidedGameStore store) {
        this(store, Clock.systemUTC());
    }

    GuidedGameService(GuidedGameStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    @Override
    @Transactional
    public Game start(
            String accountId, Side ownerSide, int rating, String startFen, List<String> openingMoves, Opponent opponent) {
        requireAccount(accountId);
        if (ownerSide == null || rating < MIN_RATING || rating > MAX_RATING || opponent == null) {
            throw new IllegalArgumentException("Side, rating, or opponent is invalid");
        }
        List<String> opening = openingMoves == null ? List.of() : openingMoves;
        ExplorerPosition start = ExplorerPosition.parse(startFen == null ? START_FEN : startFen)
                .orElseThrow(() -> new IllegalArgumentException("Start position is invalid"));
        ExplorerLine line = opening.size() > MAX_OPENING_PLIES ? null : ExplorerLine.play(start, opening).orElse(null);
        if (line == null || !line.end().hasLegalMove()) {
            throw new IllegalArgumentException("Opening moves are invalid");
        }
        boolean ownerToMove = line.end().whiteToMove() == (ownerSide == Side.WHITE);
        Phase phase = ownerToMove ? Phase.OWNER_TO_MOVE : Phase.ENGINE_TO_MOVE;
        long id = store.start(accountId, ownerSide, rating, opponent, phase, start.fen(),
                line.steps().stream().map(ExplorerLine.Step::uci).toList(), now());
        return game(accountId, id).orElseThrow();
    }

    @Override
    @Transactional
    public Optional<Game> startLine(
            String accountId, Side ownerSide, int rating, String startFen, List<String> moves, Opponent opponent) {
        ExplorerLine line = ExplorerPosition.parse(startFen == null ? START_FEN : startFen)
                .flatMap(start -> ExplorerLine.play(start, moves))
                .orElse(null);
        if (line == null || moves.size() > MAX_OPENING_PLIES || !line.end().hasLegalMove()) {
            return Optional.empty();
        }
        // Started where the line ends, so its first moves are not kept apart as an opening.
        boolean ownerFirst = line.start().whiteToMove() == (ownerSide == Side.WHITE);
        Game started = start(accountId, ownerSide, rating, line.start().fen(), List.of(), opponent);
        for (int ply = 0; ply < line.steps().size(); ply++) {
            store.insertMove(started.id(), ply, line.steps().get(ply).uci(), (ply % 2 == 0) == ownerFirst);
        }
        Phase begun = started.phase();
        Phase now = line.steps().size() % 2 == 0 ? begun
                : begun == Phase.OWNER_TO_MOVE ? Phase.ENGINE_TO_MOVE : Phase.OWNER_TO_MOVE;
        if (now != begun && !store.movePhase(accountId, started.id(), line.steps().size(), begun, now)) {
            throw new IllegalStateException("Game was not stored");
        }
        return game(accountId, started.id());
    }

    @Override
    public Optional<Game> game(String accountId, long gameId) {
        requireAccount(accountId);
        return store.game(accountId, gameId).map(row -> view(row, store.moves(row.id()), store.attempts(row.id())));
    }

    @Override
    public List<Summary> saved(String accountId) {
        requireAccount(accountId);
        return store.saved(accountId);
    }

    @Override
    @Transactional
    public Outcome propose(
            String accountId, long gameId, int ply, HelpLevel helpLevel, Response response, Review review) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (row.phase() != Phase.OWNER_TO_MOVE || moves.size() != ply) {
            return Outcome.STALE;
        }
        if (helpLevel == null || !validResponse(response)) {
            return Outcome.INVALID;
        }
        ExplorerPosition position = replay(row, moves).end();
        ExplorerLine played = ExplorerLine.play(position, List.of(response.move())).orElse(null);
        if (played == null) {
            return Outcome.ILLEGAL_MOVE;
        }
        String move = played.steps().getFirst().uci();
        long attempts = store.attempts(gameId).stream().filter(attempt -> attempt.ply() == ply).count();
        if (attempts >= MAX_ATTEMPTS || !validReview(review, position, played.end())) {
            return Outcome.INVALID;
        }
        // Every move is kept at once; Stockfish's review is shown beside the board (owner decision, 2026-12-09).
        if (!keepOwnerMove(row, accountId, ply, move)) {
            return Outcome.STALE;
        }
        Map<Step, Answer> answers = new EnumMap<>(Step.class);
        response.answers().forEach((step, answer) -> answers.put(step, new Answer(
                answer.text() == null ? "" : answer.text().strip(), answer.notSure())));
        store.insertAttempt(gameId, ply, (int) attempts, move, AttemptState.KEPT, helpLevel, review, answers, now());
        return Outcome.DONE;
    }

    @Override
    @Transactional
    public Outcome playUnjudged(String accountId, long gameId, int ply, String move) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (row.phase() != Phase.OWNER_TO_MOVE || moves.size() != ply) {
            return Outcome.STALE;
        }
        ExplorerLine played = move == null ? null
                : ExplorerLine.play(replay(row, moves).end(), List.of(move)).orElse(null);
        if (played == null) {
            return Outcome.ILLEGAL_MOVE;
        }
        return keepOwnerMove(row, accountId, ply, played.steps().getFirst().uci()) ? Outcome.DONE : Outcome.STALE;
    }

    /** Stores the owner's legal {@code move} and passes the turn; false when the game has moved on. */
    private boolean keepOwnerMove(GameRow row, String accountId, int ply, String move) {
        if (!store.movePhase(accountId, row.id(), ply, Phase.OWNER_TO_MOVE, Phase.ENGINE_TO_MOVE)) {
            return false;
        }
        store.insertMove(row.id(), ply, move, true);
        finishIfOver(row, store.moves(row.id()));
        return true;
    }

    @Override
    @Transactional
    public Outcome keepReview(
            String accountId, long gameId, int ply, String fenBefore, String move, Review review) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        if (ply < row.openingPlies()) {
            return Outcome.INVALID;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (ply >= moves.size() || !moves.get(ply).move().equals(move)) {
            return Outcome.STALE;
        }
        ExplorerPosition before = replay(row, moves.subList(0, ply)).end();
        if (!before.fen().equals(fenBefore)) {
            return Outcome.STALE;
        }
        List<AttemptRow> attempts = store.attempts(gameId).stream().filter(attempt -> attempt.ply() == ply).toList();
        if (attempts.stream().anyMatch(attempt -> attempt.state() == AttemptState.KEPT)) {
            return Outcome.DONE;
        }
        ExplorerPosition after = ExplorerLine.play(before, List.of(move)).orElseThrow().end();
        if (attempts.size() >= MAX_ATTEMPTS || !validReview(review, before, after)) {
            return Outcome.INVALID;
        }
        store.insertAttempt(gameId, ply, attempts.size(), move, AttemptState.KEPT, HelpLevel.NONE, review, Map.of(), now());
        return Outcome.DONE;
    }

    @Override
    @Transactional
    public Outcome takeBack(String accountId, long gameId, int ply) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (ply >= moves.size()) {
            return Outcome.STALE;
        }
        if (ply < row.openingPlies()) {
            return Outcome.INVALID;
        }
        boolean ownerToMove = replay(row, moves.subList(0, ply)).end().whiteToMove() == (row.ownerSide() == Side.WHITE);
        return store.takeBack(accountId, gameId, ply, row.phase(), moves.size(),
                ownerToMove ? Phase.OWNER_TO_MOVE : Phase.ENGINE_TO_MOVE) ? Outcome.DONE : Outcome.STALE;
    }

    @Override
    @Transactional
    public Outcome chooseReply(String accountId, long gameId, int ply, String move) {
        return playReply(accountId, gameId, ply, move, null, true);
    }

    @Override
    @Transactional
    public Outcome switchSide(String accountId, long gameId, int ply) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (row.phase() == Phase.FINISHED || moves.size() != ply) {
            return Outcome.STALE;
        }
        Side side = row.ownerSide() == Side.WHITE ? Side.BLACK : Side.WHITE;
        boolean ownerToMove = replay(row, moves).end().whiteToMove() == (side == Side.WHITE);
        return store.switchSide(accountId, gameId, ply, side, ownerToMove ? Phase.OWNER_TO_MOVE : Phase.ENGINE_TO_MOVE)
                ? Outcome.DONE : Outcome.STALE;
    }

    @Override
    @Transactional
    public Outcome setOpponent(String accountId, long gameId, Opponent opponent, int rating) {
        requireAccount(accountId);
        if (opponent == null || rating < MIN_RATING || rating > MAX_RATING) {
            return Outcome.INVALID;
        }
        return store.setOpponent(accountId, gameId, opponent, rating) ? Outcome.DONE : Outcome.NOT_FOUND;
    }

    @Override
    @Transactional
    public Outcome reply(String accountId, long gameId, int ply, String move, ReplyChoice choice) {
        return playReply(accountId, gameId, ply, move, choice, false);
    }

    private Outcome playReply(String accountId, long gameId, int ply, String move, ReplyChoice choice, boolean manual) {
        requireAccount(accountId);
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return Outcome.NOT_FOUND;
        }
        List<MoveRow> moves = store.moves(gameId);
        if (row.phase() != Phase.ENGINE_TO_MOVE || moves.size() != ply) {
            return Outcome.STALE;
        }
        // Only a game against common replies plays one; Stockfish can play in either game.
        if (choice != null && row.opponent().kind() != Opponent.Kind.COMMON_REPLIES) {
            return Outcome.INVALID;
        }
        ExplorerLine played = move == null ? null
                : ExplorerLine.play(replay(row, moves).end(), List.of(move)).orElse(null);
        if (played == null) {
            return Outcome.ILLEGAL_MOVE;
        }
        if (!store.movePhase(accountId, gameId, ply, Phase.ENGINE_TO_MOVE, Phase.OWNER_TO_MOVE)) {
            return Outcome.STALE;
        }
        store.insertMove(gameId, ply, played.steps().getFirst().uci(), false, choice, manual);
        finishIfOver(row, store.moves(gameId));
        return Outcome.DONE;
    }

    @Override
    @Transactional
    public Outcome stop(String accountId, long gameId) {
        requireAccount(accountId);
        if (store.game(accountId, gameId).isEmpty()) {
            return Outcome.NOT_FOUND;
        }
        return store.stop(accountId, gameId) ? Outcome.DONE : Outcome.STALE;
    }

    @Override
    @Transactional
    public SaveOutcome save(String accountId, long gameId, String title) {
        requireAccount(accountId);
        if (title != null && (title.isBlank() || title.strip().length() > MAX_TITLE_LENGTH)) {
            throw new IllegalArgumentException("Title is invalid");
        }
        GameRow row = store.game(accountId, gameId).orElse(null);
        if (row == null) {
            return SaveOutcome.NOT_FOUND;
        }
        if (!row.saved() && store.savedCount(accountId) >= MAX_SAVED) {
            return SaveOutcome.FULL;
        }
        store.save(accountId, gameId, title == null ? null : title.strip(), now());
        return SaveOutcome.SAVED;
    }

    @Override
    @Transactional
    public boolean delete(String accountId, long gameId) {
        requireAccount(accountId);
        return store.delete(accountId, gameId);
    }

    @Override
    @Transactional
    public int discardUnsaved() {
        return store.deleteAllUnsaved();
    }

    /** Ends the game when its last move ended it on the board, or when it reached the ply limit. */
    private void finishIfOver(GameRow row, List<MoveRow> moves) {
        ChessGame game = new ChessGame(row.startFen());
        for (MoveRow move : moves) {
            game.playMove(game.getMove(NotationType.UCI, move.move()));
        }
        ChessGameResult result = game.getGameResult();
        if (result != null) {
            store.finish(row.id(), result(result.chessGameResultType), ending(result));
        } else if (moves.size() >= MAX_PLIES) {
            store.finish(row.id(), Result.DRAW, Ending.MOVE_LIMIT);
        }
    }

    private static Result result(ChessGameResultType type) {
        return switch (type) {
            case WHITE_WINS -> Result.WHITE_WINS;
            case BLACK_WINS -> Result.BLACK_WINS;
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

    private static Game view(GameRow row, List<MoveRow> moves, List<AttemptRow> attempts) {
        ExplorerLine line = replay(row, moves);
        List<Move> played = new ArrayList<>();
        for (int index = 0; index < moves.size(); index++) {
            MoveRow move = moves.get(index);
            ExplorerPosition before = index == 0 ? line.start() : line.steps().get(index - 1).position();
            List<Attempt> at = attemptsAt(attempts, move.ply(), before).stream()
                    .filter(attempt -> move.byOwner() || attempt.state() == AttemptState.KEPT)
                    .toList();
            ExplorerLine.Step step = line.steps().get(index);
            played.add(new Move(move.ply(), move.move(), step.san(), move.byOwner(), at, move.reply(), move.manual(),
                    step.position().fen()));
        }
        int ply = moves.size();
        // While the owner reasons again, a retried attempt shows its move and answers but not
        // Stockfish's review, which names the better move.
        List<Attempt> retried = row.phase() == Phase.OWNER_TO_MOVE
                ? attemptsAt(attempts, ply, line.end()).stream()
                        .filter(attempt -> attempt.state() == AttemptState.RETRIED)
                        .map(GuidedGameService::withoutReview)
                        .toList()
                : List.of();
        ExplorerPosition previous = ply == 0 ? null : ply == 1 ? line.start() : line.steps().get(ply - 2).position();
        ExplorerLine.Step last = ply == 0 ? null : line.steps().getLast();
        return new Game(
                row.id(),
                row.ownerSide(),
                row.rating(),
                row.opponent(),
                row.saved(),
                row.title(),
                row.phase(),
                row.result(),
                row.ending(),
                line.start().fen(),
                row.openingPlies(),
                line.end().fen(),
                previous == null ? null : previous.fen(),
                last == null ? null : last.uci(),
                last == null ? null : last.san(),
                ply,
                List.copyOf(played),
                retried,
                row.startedAt());
    }

    private static Attempt withoutReview(Attempt attempt) {
        return new Attempt(attempt.attemptNumber(), attempt.move(), attempt.moveSan(), attempt.helpLevel(),
                attempt.answers(), null, attempt.state());
    }

    private static List<Attempt> attemptsAt(List<AttemptRow> attempts, int ply, ExplorerPosition before) {
        return attempts.stream().filter(attempt -> attempt.ply() == ply).map(attempt -> {
            ExplorerLine played = ExplorerLine.play(before, List.of(attempt.move())).orElseThrow();
            return new Attempt(
                    attempt.attemptNumber(),
                    attempt.move(),
                    played.steps().getFirst().san(),
                    attempt.helpLevel(),
                    attempt.answers(),
                    new ReviewView(attempt.review(),
                            san(before, attempt.review().bestLine()),
                            san(played.end(), attempt.review().answerLine()),
                            san(before, attempt.review().secondLine())),
                    attempt.state());
        }).toList();
    }

    private static List<String> san(ExplorerPosition position, List<String> line) {
        return ExplorerLine.play(position, line).orElseThrow().steps().stream()
                .map(ExplorerLine.Step::san).toList();
    }

    private static ExplorerLine replay(GameRow row, List<MoveRow> moves) {
        ExplorerPosition start = ExplorerPosition.parse(row.startFen())
                .orElseThrow(() -> new IllegalStateException("Stored start position does not parse"));
        // A game can be longer than one explorer line, so it is replayed a line at a time.
        List<ExplorerLine.Step> steps = new ArrayList<>(moves.size());
        ExplorerPosition position = start;
        for (int from = 0; from < moves.size(); from += ExplorerLine.MAX_MOVES) {
            List<MoveRow> part = moves.subList(from, Math.min(moves.size(), from + ExplorerLine.MAX_MOVES));
            ExplorerLine line = ExplorerLine.play(position, part.stream().map(MoveRow::move).toList())
                    .orElseThrow(() -> new IllegalStateException("Stored game does not replay"));
            steps.addAll(line.steps());
            position = line.end();
        }
        return new ExplorerLine(start, steps);
    }

    /** All four steps, each text or Not sure, and a move: a game move cannot be Not sure. */
    private static boolean validResponse(Response response) {
        if (response == null || response.answers() == null || response.moveNotSure() || response.move() == null
                || !response.answers().keySet().equals(Set.of(Step.values()))) {
            return false;
        }
        for (Answer answer : response.answers().values()) {
            if (answer == null) {
                return false;
            }
            String text = answer.text() == null ? "" : answer.text().strip();
            if (text.length() > GuidedGames.MAX_ANSWER_LENGTH || (!answer.notSure() && text.isEmpty())) {
                return false;
            }
        }
        return true;
    }

    /**
     * A review whose lines replay, whose answer line is empty exactly when the move ended the game,
     * and whose second line, if any, starts with a move other than the best line's.
     */
    private static boolean validReview(Review review, ExplorerPosition before, ExplorerPosition after) {
        if (review == null || !LABELS.contains(review.label()) || !MATE_EVENTS.contains(review.mateEvent())
                || !(review.lossPercentagePoints() >= 0 && review.lossPercentagePoints() <= 100)
                || review.whiteExpectedBefore() < 0 || review.whiteExpectedBefore() > 2000
                || review.whiteExpectedAfter() < 0 || review.whiteExpectedAfter() > 2000
                || review.bestLine().isEmpty() || review.bestLine().size() > MAX_LINE_MOVES
                || review.answerLine().size() > MAX_LINE_MOVES
                || review.answerLine().isEmpty() == after.hasLegalMove()
                || review.secondLine().size() > MAX_LINE_MOVES
                // A score after the move only while the game goes on.
                || (!after.hasLegalMove() && (review.whiteCpAfter() != null || review.whiteMateAfter() != null))
                || (!review.secondLine().isEmpty() && review.secondLine().getFirst().equals(review.bestLine().getFirst()))) {
            return false;
        }
        return ExplorerLine.play(before, review.bestLine()).isPresent()
                && ExplorerLine.play(after, review.answerLine()).isPresent()
                && ExplorerLine.play(before, review.secondLine()).isPresent();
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
