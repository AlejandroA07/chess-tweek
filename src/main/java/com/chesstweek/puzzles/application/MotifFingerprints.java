package com.chesstweek.puzzles.application;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;

/**
 * The patterns of the Lichess motifs that are one family each ({@code docs/specs/pattern-families.md},
 * decision 16). The Theme names the family; the fingerprint says which pieces are in it, without squares.
 * Each pattern is found where Lichess finds the Theme:
 *
 * <ul>
 *   <li>{@code advancedPawn}: the first pawn move to the last two ranks: {@code p-step} or the promotion
 *       ({@code p-q}), with {@code px} when the pawn takes;
 *   <li>{@code attackingF2F7}: the piece that takes next to the king, and the piece taken ({@code n-p});
 *   <li>{@code capturingDefender}: the piece that takes, the defender taken, and the piece it guarded, or
 *       {@code mate} ({@code n-b-q});
 *   <li>{@code doubleCheck}: the piece that moves and the other piece that gives check ({@code n-r});
 *   <li>{@code hangingPiece}: the piece that takes and the piece taken by the first move ({@code q-n});
 *   <li>{@code sacrifice}: the most valuable piece given up, and whether mate follows ({@code q-mate},
 *       {@code q-other});
 *   <li>{@code trappedPiece}: the piece that moves before the trapped piece is lost, and the trapped
 *       piece ({@code p-n});
 *   <li>{@code exposedKing}, {@code kingsideAttack}, {@code queensideAttack}: the kinds of piece the solver
 *       moves, and whether mate follows ({@code qr-mate}).
 * </ul>
 *
 * <p>The key is URL-safe: moves as in {@link ForkFingerprints}, joined by {@code .} and ended by {@code _}, then
 * the pattern. They are the moves before the pattern; for a sacrifice, the moves up to the piece being
 * taken; for a hanging piece and the attacks, the whole solution. Any change that can change a key must
 * raise {@link #RULES_VERSION}.
 */
public final class MotifFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    private static final Map<String, Function<SolutionLine, Optional<SolutionLine.Found>>> RULES = Map.of(
            "advancedPawn", MotifFingerprints::advancedPawn,
            "attackingF2F7", MotifFingerprints::attackingF2F7,
            "capturingDefender", MotifFingerprints::capturingDefender,
            "doubleCheck", MotifFingerprints::doubleCheck,
            "exposedKing", SolutionLine::movers,
            "hangingPiece", MotifFingerprints::hangingPiece,
            "kingsideAttack", SolutionLine::movers,
            "queensideAttack", SolutionLine::movers,
            "sacrifice", MotifFingerprints::sacrifice,
            "trappedPiece", MotifFingerprints::trappedPiece);

    private MotifFingerprints() {}

    /** The {@code theme}'s pattern in the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String theme, String positionFen, List<String> solution) {
        return SolutionLine.fingerprint(positionFen, solution, RULES.get(theme));
    }

    private static Optional<SolutionLine.Found> advancedPawn(SolutionLine line) {
        int seventh = line.solver() == Side.WHITE ? 6 : 1;
        for (int index = 0; index < line.moves().size(); index += 2) {
            Move move = line.moves().get(index);
            if (line.mover(index).pieceType == PieceType.PAWN && (move.promotion != null || move.to.y == seventh)) {
                String takes = move.from.x == move.to.x ? "p-" : "px-";
                return Optional.of(new SolutionLine.Found(
                        index, takes + (move.promotion == null ? "step" : SolutionMoves.letter(move.promotion))));
            }
        }
        return Optional.empty();
    }

    private static Optional<SolutionLine.Found> attackingF2F7(SolutionLine line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            Square to = line.moves().get(index).to;
            Piece taken = line.before(index).getPiece(to);
            if (taken != null && (to == Square.F2 || to == Square.F7)) {
                return Optional.of(new SolutionLine.Found(index, SolutionLine.letter(line.mover(index)) + "-" + SolutionLine.letter(taken)));
            }
        }
        return Optional.empty();
    }

    /** The solver takes a piece, and next takes what it guarded, or mates where it stood guard. */
    private static Optional<SolutionLine.Found> capturingDefender(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Move move = line.moves().get(index);
            Move taking = line.moves().get(index - 2);
            ChessGame before = line.before(index - 2);
            Piece defender = before.getPiece(taking.to);
            if (defender == null || taking.to.equals(move.from) || before.isKingAttacked()
                    || line.after(index - 2).isKingAttacked()
                    || !SolutionMoves.Attacks.attackedBy(before, taking.to).contains(move.to)) {
                continue;
            }
            Piece won = line.before(index).getPiece(move.to);
            boolean mates = SolutionLine.mate(line.after(index));
            if (mates || (won != null && line.mover(index).pieceType != PieceType.KING
                    && SolutionMoves.value(won.pieceType) <= SolutionMoves.value(line.mover(index).pieceType)
                    && !line.moves().get(index - 1).to.equals(move.to)
                    && !SolutionLine.defended(line.before(index), move.to))) {
                return Optional.of(new SolutionLine.Found(index - 2, SolutionLine.letter(line.mover(index - 2)) + "-" + SolutionLine.letter(defender) + "-"
                        + (mates ? "mate" : SolutionLine.letter(won))));
            }
        }
        return Optional.empty();
    }

    private static Optional<SolutionLine.Found> doubleCheck(SolutionLine line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            ChessGame after = line.after(index);
            Set<Square> checking = after.isKingAttacked() ? after.getSquaresAttackingKing() : Set.of();
            if (checking.size() > 1) {
                Square moved = line.moves().get(index).to;
                return Optional.of(new SolutionLine.Found(index, checking.stream()
                        .sorted(Comparator.comparing((Square square) -> !square.equals(moved)).thenComparing(square -> square))
                        .map(square -> SolutionLine.letter(after.getPiece(square))).collect(Collectors.joining("-"))));
            }
        }
        return Optional.empty();
    }

    private static Optional<SolutionLine.Found> hangingPiece(SolutionLine line) {
        Piece taken = line.before(0).getPiece(line.moves().getFirst().to);
        return taken == null ? Optional.empty()
                : Optional.of(new SolutionLine.Found(line.moves().size(), SolutionLine.letter(line.mover(0)) + "-" + SolutionLine.letter(taken)));
    }

    /** From the solver's second move on, two pawns or more behind the start: the best piece lost until then. */
    private static Optional<SolutionLine.Found> sacrifice(SolutionLine line) {
        int start = balance(line.before(0), line.solver());
        for (int index = 2; index < line.moves().size(); index += 2) {
            if (balance(line.after(index), line.solver()) - start > -2) {
                continue;
            }
            int taken = -1;
            for (int reply = 1; reply < index; reply += 2) {
                Piece lost = lost(line, reply);
                if (lost != null && (taken < 0 || SolutionMoves.value(lost.pieceType)
                        > SolutionMoves.value(lost(line, taken).pieceType))) {
                    taken = reply;
                }
            }
            return taken < 0 ? Optional.empty()
                    : Optional.of(new SolutionLine.Found(taken + 1, SolutionLine.letter(lost(line, taken)) + "-" + line.end()));
        }
        return Optional.empty();
    }

    private static Piece lost(SolutionLine line, int reply) {
        return SolutionMoves.capturedBy(line.before(reply), line.moves().get(reply));
    }

    /** The solver takes a piece that had no safe square on the opponent's move before. */
    private static Optional<SolutionLine.Found> trappedPiece(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Square to = line.moves().get(index).to;
            Piece taken = line.before(index).getPiece(to);
            if (taken == null || taken.pieceType == PieceType.PAWN) {
                continue;
            }
            Move reply = line.moves().get(index - 1);
            Square stood = reply.to.equals(to) ? reply.from : to;
            if (trapped(line.before(index - 1), stood)) {
                return Optional.of(new SolutionLine.Found(index - 2, SolutionLine.letter(line.mover(index - 2)) + "-"
                        + SolutionLine.letter(line.before(index - 1).getPiece(stood))));
            }
        }
        return Optional.empty();
    }

    /** The side's material minus the other side's, in pawns. */
    private static int balance(ChessGame game, Side side) {
        int balance = 0;
        for (Square square : game.getOccupiedSquares()) {
            Piece piece = game.getPiece(square);
            if (piece.pieceType != PieceType.KING) {
                balance += (piece.side == side ? 1 : -1) * SolutionMoves.value(piece.pieceType);
            }
        }
        return balance;
    }

    /** Whether the piece on {@code square}, whose side is to move, is lost wherever it goes. */
    private static boolean trapped(ChessGame game, Square square) {
        Piece piece = game.getPiece(square);
        if (piece == null || piece.pieceType == PieceType.PAWN || piece.pieceType == PieceType.KING
                || game.isKingAttacked() || !SolutionLine.badSpot(game, square)) {
            return false;
        }
        for (Move escape : game.getLegalMoves(square)) {
            Piece taken = game.getPiece(escape.to);
            if (taken != null && SolutionMoves.value(taken.pieceType) >= SolutionMoves.value(piece.pieceType)) {
                return false;
            }
            ChessGame after = game.clone();
            after.playMove(escape);
            if (!SolutionLine.badSpot(after, escape.to)) {
                return false;
            }
        }
        return true;
    }
}
