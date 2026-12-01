package com.chesstweek.gamereview.internal.engine;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.gamereview.EngineProfile;
import com.chesstweek.gamereview.EngineStatus;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.gamereview.internal.analysis.Evaluation;
import com.chesstweek.gamereview.internal.analysis.GamePhases;
import com.chesstweek.gamereview.internal.analysis.MoveRules;
import com.chesstweek.gamereview.internal.analysis.ReplayedGame;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader;
import com.chesstweek.gamereview.internal.persistence.EngineProfileStore;
import com.chesstweek.gamereview.internal.review.GameReviewService;
import com.chesstweek.gamereview.internal.review.TacticDetector;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Square;

/**
 * Two fixed-node searches in one engine session, the position before the move and the position
 * after it, with the profile's settings as in a game analysis (its MultiPV included), judged by
 * {@link MoveRules}. A move that ends the game is judged on the board, as in a game analysis.
 */
@Service
class StockfishMoveJudgeService implements MoveJudge {

    static final Duration SETTINGS_TIMEOUT = Duration.ofSeconds(15);
    static final Duration SEARCH_TIMEOUT = Duration.ofSeconds(60);

    private final StockfishEngineAccess engine;
    private final EngineProfileStore profiles;

    StockfishMoveJudgeService(StockfishEngineAccess engine, EngineProfileStore profiles) {
        this.engine = engine;
        this.profiles = profiles;
    }

    @Override
    public Result judge(ExplorerPosition before, String uci, Depth depth, Previous previous) {
        Optional<ExplorerLine> played = ExplorerLine.play(before, List.of(uci));
        if (played.isEmpty() || !played.get().steps().getFirst().uci().equals(uci) || depth == null) {
            throw new IllegalArgumentException("The move must be legal in the position, in standard form");
        }
        if (previous != null && !ExplorerLine.play(previous.before(), List.of(previous.uci()))
                .map(line -> line.end().equals(before)).orElse(false)) {
            throw new IllegalArgumentException("The previous move must reach the judged position");
        }
        ExplorerPosition after = played.get().end();
        String san = played.get().steps().getFirst().san();
        ReplayedGame.Terminal terminal = terminal(after);
        EngineProfile profile;
        try {
            profile = profiles.latest().orElse(null);
        } catch (DataAccessException exception) {
            return Result.failed(Status.FAILED);
        }
        if (profile == null) {
            return Result.failed(Status.NO_PROFILE);
        }
        long nodes = depth == Depth.DEEP ? profile.deepNodes() : profile.quickNodes();
        var outcome = engine.withReadyEngine((connection, engineName) -> {
            if (!engineName.equals(profile.engineName())) {
                return Result.failed(Status.PROFILE_OUTDATED);
            }
            connection.send("setoption name Threads value " + profile.threads());
            connection.send("setoption name Hash value " + profile.hashMb());
            connection.send("setoption name MultiPV value " + profile.multiPv());
            connection.send("setoption name UCI_ShowWDL value true");
            connection.send("ucinewgame");
            connection.send("isready");
            connection.awaitLine("readyok"::equals, line -> {}, SETTINGS_TIMEOUT);
            Evaluation beforeSearch = search(connection, before, nodes);
            if (beforeSearch == null) {
                return Result.failed(Status.FAILED);
            }
            MoveRules.After afterJudged;
            if (terminal == ReplayedGame.Terminal.NONE) {
                Evaluation afterSearch = search(connection, after, nodes);
                if (afterSearch == null) {
                    return Result.failed(Status.FAILED);
                }
                afterJudged = new MoveRules.After.Searched(afterSearch);
            } else {
                afterJudged = new MoveRules.After.Finished(terminal);
            }
            return new Result(Status.READY, judgement(uci, san, before, beforeSearch, afterJudged, terminal, depth, previous));
        });
        EngineStatus.State state = outcome.status().state();
        if (state == EngineStatus.State.BUSY) {
            return Result.failed(Status.ENGINE_BUSY);
        }
        if (state != EngineStatus.State.READY) {
            return Result.failed(Status.ENGINE_UNAVAILABLE);
        }
        return outcome.value() == null ? Result.failed(Status.FAILED) : outcome.value();
    }

    private static Evaluation search(UciConnection connection, ExplorerPosition position, long nodes)
            throws UciConnection.UciException {
        // The FEN comes from a parsed, validated position, so it holds no line breaks.
        connection.send("position fen " + position.fen());
        connection.send("go nodes " + nodes);
        var output = new UciSearchOutput();
        String bestMove = connection.awaitLine(line -> line.startsWith("bestmove "), output::accept, SEARCH_TIMEOUT);
        return output.finish(bestMove);
    }

    private static Judgement judgement(
            String uci,
            String san,
            ExplorerPosition before,
            Evaluation beforeSearch,
            MoveRules.After after,
            ReplayedGame.Terminal terminal,
            Depth depth,
            Previous previous) {
        MoveRules.Verdict verdict = MoveRules.judge(uci, beforeSearch, after);
        boolean whiteMoved = before.whiteToMove();
        Evaluation.Line best = beforeSearch.best();
        com.chesstweek.gamereview.internal.analysis.Score scoreAfter = null;
        List<String> answerLine = List.of();
        if (after instanceof MoveRules.After.Searched searched) {
            Evaluation.Line answer = searched.evaluation().best();
            // The opponent is to move after the move, so its score is from the other side.
            scoreAfter = answer.score();
            answerLine = limit(answer.pv());
        }
        return new Judgement(
                verdict.playedBest(),
                switch (verdict.label()) {
                    case NONE -> Label.NONE;
                    case INACCURACY -> Label.INACCURACY;
                    case MISTAKE -> Label.MISTAKE;
                    case BLUNDER -> Label.BLUNDER;
                },
                switch (verdict.mateEvent()) {
                    case NONE -> MateEvent.NONE;
                    case MISSED_MATE -> MateEvent.MISSED_MATE;
                    case ALLOWED_MATE -> MateEvent.ALLOWED_MATE;
                },
                verdict.lossPercentagePoints(),
                forWhite(verdict.before().halfPermille(), whiteMoved),
                forWhite(verdict.after().halfPermille(), whiteMoved),
                fromWhite(best.score(), whiteMoved),
                limit(best.pv()),
                scoreAfter == null ? null : fromWhite(scoreAfter, !whiteMoved),
                answerLine,
                switch (terminal) {
                    case NONE -> Ending.NONE;
                    case CHECKMATE -> Ending.CHECKMATE;
                    case STALEMATE -> Ending.STALEMATE;
                },
                review(uci, san, before, beforeSearch, after, verdict, depth, previous));
    }

    /**
     * The Game Review's finding for the move, built exactly as a stored analysis move is: the
     * searches' lines, the verdict, the phase, and the opponent's previous move for the tactic
     * rules that look one move back.
     */
    private static GameReviews.JudgedMove review(
            String uci,
            String san,
            ExplorerPosition before,
            Evaluation beforeSearch,
            MoveRules.After after,
            MoveRules.Verdict verdict,
            Depth depth,
            Previous previous) {
        int ply = ply(before);
        var stored = new AnalysisVersionReader.StoredMove(
                ply,
                san,
                uci,
                before.fen(),
                phase(before, ply),
                depth == Depth.DEEP ? "deep" : "quick",
                lower(verdict.label()),
                lower(verdict.mateEvent()),
                verdict.playedBest(),
                beforeSearch.best().move(),
                verdict.before().halfPermille(),
                verdict.after().halfPermille(),
                verdict.loss(),
                after instanceof MoveRules.After.Finished finished ? lower(finished.terminal()) : "none",
                storedLines(beforeSearch),
                after instanceof MoveRules.After.Searched searched ? storedLines(searched.evaluation()) : List.of());
        return GameReviewService.judgedMove(stored, previous == null
                ? null
                : new TacticDetector.Previous(previous.before().fen(), previous.uci()));
    }

    /** The move's ply counted from the game's start, from the position's move number. */
    static int ply(ExplorerPosition before) {
        int fullMove = Integer.parseInt(before.fen().split(" ")[5]);
        return (fullMove - 1) * 2 + (before.whiteToMove() ? 1 : 2);
    }

    /**
     * The Game Review's inferred phase for a lone position: the opening for the first
     * {@value GamePhases#INFERRED_OPENING_PLIES} plies, the endgame once no queen remains and
     * non-pawn material is at most {@value GamePhases#INFERRED_ENDGAME_MAX_NON_PAWN_MATERIAL}, and
     * the middlegame otherwise.
     */
    static String phase(ExplorerPosition before, int ply) {
        if (ply - 1 < GamePhases.INFERRED_OPENING_PLIES) {
            return "opening";
        }
        ChessGame game = new ChessGame(before.fen());
        int queens = 0;
        int material = 0;
        for (Square square : game.getOccupiedSquares()) {
            PieceType type = game.getPiece(square).pieceType;
            queens += type == PieceType.QUEEN ? 1 : 0;
            material += switch (type) {
                case KNIGHT, BISHOP -> 3;
                case ROOK -> 5;
                case QUEEN -> 9;
                case PAWN, KING -> 0;
            };
        }
        return queens == 0 && material <= GamePhases.INFERRED_ENDGAME_MAX_NON_PAWN_MATERIAL ? "endgame" : "middlegame";
    }

    private static List<AnalysisVersionReader.StoredLine> storedLines(Evaluation evaluation) {
        return evaluation.lines().stream().map(line -> {
            Integer cp = line.score() instanceof com.chesstweek.gamereview.internal.analysis.Score.Centipawns centipawns
                    ? centipawns.value() : null;
            Integer mate = line.score() instanceof com.chesstweek.gamereview.internal.analysis.Score.Mate moves
                    ? moves.moves() : null;
            return new AnalysisVersionReader.StoredLine(
                    line.move(), cp, mate, line.wdl().win(), line.wdl().draw(), line.wdl().loss(), line.pv());
        }).toList();
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    /** An expected score for the mover, as White's. */
    private static int forWhite(int moverExpected, boolean whiteMoved) {
        return whiteMoved ? moverExpected : EXPECTED_SCORE_MAX - moverExpected;
    }

    /** The engine's score is from the side to move; {@link Score} is from White's side. */
    private static Score fromWhite(
            com.chesstweek.gamereview.internal.analysis.Score score, boolean whiteToMove) {
        int sign = whiteToMove ? 1 : -1;
        return switch (score) {
            case com.chesstweek.gamereview.internal.analysis.Score.Centipawns centipawns ->
                    new Score(sign * centipawns.value(), null);
            case com.chesstweek.gamereview.internal.analysis.Score.Mate mate ->
                    new Score(null, sign * mate.moves());
        };
    }

    private static List<String> limit(List<String> line) {
        return line.subList(0, Math.min(line.size(), MAX_LINE_MOVES));
    }

    private static ReplayedGame.Terminal terminal(ExplorerPosition position) {
        ChessGame game = new ChessGame(position.fen());
        if (!game.getLegalMoves().isEmpty()) {
            return ReplayedGame.Terminal.NONE;
        }
        return game.isKingAttacked() ? ReplayedGame.Terminal.CHECKMATE : ReplayedGame.Terminal.STALEMATE;
    }
}
