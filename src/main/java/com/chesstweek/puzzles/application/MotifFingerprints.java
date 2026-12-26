package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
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

import com.chesstweek.puzzles.api.PatternFamilies;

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

    /** A solution as it is played: the position before each move, the moves, and the position after the last. */
    private record Line(List<ChessGame> positions, List<Move> moves, List<String> shapes) {

        ChessGame before(int index) {
            return positions.get(index);
        }

        ChessGame after(int index) {
            return positions.get(index + 1);
        }

        Piece mover(int index) {
            return before(index).getPiece(moves.get(index).from);
        }

        Side solver() {
            return before(0).getSideToMove();
        }

        boolean mates() {
            return mate(positions.getLast());
        }
    }

    /** A pattern, and how many of the solution's moves come before it in the key. */
    private record Found(int moves, String pattern) {}

    private static final Map<String, Function<Line, Optional<Found>>> RULES = Map.of(
            "advancedPawn", MotifFingerprints::advancedPawn,
            "attackingF2F7", MotifFingerprints::attackingF2F7,
            "capturingDefender", MotifFingerprints::capturingDefender,
            "doubleCheck", MotifFingerprints::doubleCheck,
            "exposedKing", MotifFingerprints::attack,
            "hangingPiece", MotifFingerprints::hangingPiece,
            "kingsideAttack", MotifFingerprints::attack,
            "queensideAttack", MotifFingerprints::attack,
            "sacrifice", MotifFingerprints::sacrifice,
            "trappedPiece", MotifFingerprints::trappedPiece);

    private MotifFingerprints() {}

    /** The {@code theme}'s pattern in the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String theme, String positionFen, List<String> solution) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        Optional<String> key = line(game, solution).flatMap(line -> RULES.get(theme).apply(line).map(found ->
                (found.moves() == 0 ? "" : String.join(".", line.shapes().subList(0, found.moves())) + '_')
                        + found.pattern()));
        return new PatternFingerprint(
                key.filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH), pieces, solution.size());
    }

    private static Optional<Line> line(ChessGame start, List<String> solution) {
        Line line = new Line(new ArrayList<>(List.of(start)), new ArrayList<>(), new ArrayList<>());
        for (String uci : solution) {
            ChessGame game = line.positions().getLast();
            Move move = SolutionMoves.legal(game, uci).orElse(null);
            if (move == null) {
                return Optional.empty();
            }
            line.moves().add(move);
            line.shapes().add(SolutionMoves.shape(game, move));
            ChessGame after = game.clone();
            after.playMove(move);
            line.positions().add(after);
        }
        return line.moves().isEmpty() ? Optional.empty() : Optional.of(line);
    }

    private static Optional<Found> advancedPawn(Line line) {
        int seventh = line.solver() == Side.WHITE ? 6 : 1;
        for (int index = 0; index < line.moves().size(); index += 2) {
            Move move = line.moves().get(index);
            if (line.mover(index).pieceType == PieceType.PAWN && (move.promotion != null || move.to.y == seventh)) {
                String takes = move.from.x == move.to.x ? "p-" : "px-";
                return Optional.of(new Found(
                        index, takes + (move.promotion == null ? "step" : SolutionMoves.letter(move.promotion))));
            }
        }
        return Optional.empty();
    }

    private static Optional<Found> attackingF2F7(Line line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            Square to = line.moves().get(index).to;
            Piece taken = line.before(index).getPiece(to);
            if (taken != null && (to == Square.F2 || to == Square.F7)) {
                return Optional.of(new Found(index, letter(line.mover(index)) + "-" + letter(taken)));
            }
        }
        return Optional.empty();
    }

    /** The solver takes a piece, and next takes what it guarded, or mates where it stood guard. */
    private static Optional<Found> capturingDefender(Line line) {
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
            boolean mates = mate(line.after(index));
            if (mates || (won != null && line.mover(index).pieceType != PieceType.KING
                    && SolutionMoves.value(won.pieceType) <= SolutionMoves.value(line.mover(index).pieceType)
                    && !line.moves().get(index - 1).to.equals(move.to)
                    && !defended(line.before(index), move.to))) {
                return Optional.of(new Found(index - 2, letter(line.mover(index - 2)) + "-" + letter(defender) + "-"
                        + (mates ? "mate" : letter(won))));
            }
        }
        return Optional.empty();
    }

    private static Optional<Found> doubleCheck(Line line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            ChessGame after = line.after(index);
            Set<Square> checking = after.isKingAttacked() ? after.getSquaresAttackingKing() : Set.of();
            if (checking.size() > 1) {
                Square moved = line.moves().get(index).to;
                return Optional.of(new Found(index, checking.stream()
                        .sorted(Comparator.comparing((Square square) -> !square.equals(moved)).thenComparing(square -> square))
                        .map(square -> letter(after.getPiece(square))).collect(Collectors.joining("-"))));
            }
        }
        return Optional.empty();
    }

    private static Optional<Found> hangingPiece(Line line) {
        Piece taken = line.before(0).getPiece(line.moves().getFirst().to);
        return taken == null ? Optional.empty()
                : Optional.of(new Found(line.moves().size(), letter(line.mover(0)) + "-" + letter(taken)));
    }

    /** From the solver's second move on, two pawns or more behind the start: the best piece lost until then. */
    private static Optional<Found> sacrifice(Line line) {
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
                    : Optional.of(new Found(taken + 1, letter(lost(line, taken)) + "-" + end(line)));
        }
        return Optional.empty();
    }

    private static Piece lost(Line line, int reply) {
        return SolutionMoves.capturedBy(line.before(reply), line.moves().get(reply));
    }

    /** The solver takes a piece that had no safe square on the opponent's move before. */
    private static Optional<Found> trappedPiece(Line line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Square to = line.moves().get(index).to;
            Piece taken = line.before(index).getPiece(to);
            if (taken == null || taken.pieceType == PieceType.PAWN) {
                continue;
            }
            Move reply = line.moves().get(index - 1);
            Square stood = reply.to.equals(to) ? reply.from : to;
            if (trapped(line.before(index - 1), stood)) {
                return Optional.of(new Found(index - 2, letter(line.mover(index - 2)) + "-"
                        + letter(line.before(index - 1).getPiece(stood))));
            }
        }
        return Optional.empty();
    }

    /** The kinds of piece that carry the attack. */
    private static Optional<Found> attack(Line line) {
        Set<PieceType> movers = EnumSet.noneOf(PieceType.class);
        for (int index = 0; index < line.moves().size(); index += 2) {
            movers.add(line.mover(index).pieceType);
        }
        return Optional.of(new Found(line.moves().size(), movers.stream().map(SolutionMoves::letter)
                .map(String::valueOf).sorted().collect(Collectors.joining()) + "-" + end(line)));
    }

    private static String end(Line line) {
        return line.mates() ? "mate" : "other";
    }

    private static String letter(Piece piece) {
        return String.valueOf(SolutionMoves.letter(piece.pieceType));
    }

    private static boolean mate(ChessGame game) {
        return game.isKingAttacked() && game.getLegalMoves().isEmpty();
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
                || game.isKingAttacked() || !badSpot(game, square)) {
            return false;
        }
        for (Move escape : game.getLegalMoves(square)) {
            Piece taken = game.getPiece(escape.to);
            if (taken != null && SolutionMoves.value(taken.pieceType) >= SolutionMoves.value(piece.pieceType)) {
                return false;
            }
            ChessGame after = game.clone();
            after.playMove(escape);
            if (!badSpot(after, escape.to)) {
                return false;
            }
        }
        return true;
    }

    /** Whether the piece is attacked, and undefended or attacked by a piece worth less. */
    private static boolean badSpot(ChessGame game, Square square) {
        Piece piece = game.getPiece(square);
        List<Square> attackers = attackers(game, square, piece.side == Side.WHITE ? Side.BLACK : Side.WHITE);
        return !attackers.isEmpty() && (!defended(game, square) || attackers.stream().anyMatch(from ->
                SolutionMoves.value(game.getPiece(from).pieceType) < SolutionMoves.value(piece.pieceType)));
    }

    /** Whether the piece is defended, also by a piece that stands behind an attacker on its line. */
    private static boolean defended(ChessGame game, Square square) {
        Side side = game.getPiece(square).side;
        List<Square> defenders = game.getOccupiedSquares().stream().filter(from -> !from.equals(square)
                && game.getPiece(from).side == side).toList();
        List<Square> attackers = attackers(game, square, side == Side.WHITE ? Side.BLACK : Side.WHITE);
        return defenders.stream().anyMatch(from -> {
            Set<Square> attacked = SolutionMoves.Attacks.attackedBy(game, from);
            return attacked.contains(square) || (SolutionMoves.slides(game.getPiece(from).pieceType)
                    && aligned(from, square) && attackers.stream().anyMatch(attacker -> attacked.contains(attacker)
                            && SolutionMoves.slides(game.getPiece(attacker).pieceType)
                            && SolutionMoves.between(from, attacker, square)));
        });
    }

    private static List<Square> attackers(ChessGame game, Square square, Side side) {
        return game.getOccupiedSquares().stream().filter(from -> game.getPiece(from).side == side
                && SolutionMoves.Attacks.attackedBy(game, from).contains(square)).toList();
    }

    private static boolean aligned(Square from, Square to) {
        int dx = Math.abs(from.x - to.x);
        int dy = Math.abs(from.y - to.y);
        return dx == 0 || dy == 0 || dx == dy;
    }
}
