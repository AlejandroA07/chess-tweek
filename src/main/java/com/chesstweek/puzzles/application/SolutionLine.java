package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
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
 * A solution as it is played, for the patterns of whole Themes ({@link MotifFingerprints},
 * {@link AdvancedThemeFingerprints}): the position before each move, the moves, and the position after the
 * last. The solver plays the moves with an even index.
 */
record SolutionLine(List<ChessGame> positions, List<Move> moves, List<String> shapes) {

    /** A pattern, and how many of the solution's moves come before it in the key. */
    record Found(int moves, String pattern) {}

    /**
     * The fingerprint of the pattern that {@code rule} finds in the solution: the moves before it, as in
     * {@link ForkFingerprints}, joined by {@code .} and ended by {@code _}, then the pattern.
     */
    static PatternFingerprint fingerprint(
            String positionFen, List<String> solution, Function<SolutionLine, Optional<Found>> rule) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        Optional<String> key = of(game, solution).flatMap(line -> rule.apply(line).map(found ->
                (found.moves() == 0 ? "" : String.join(".", line.shapes().subList(0, found.moves())) + '_')
                        + found.pattern()));
        return new PatternFingerprint(
                key.filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH), pieces, solution.size());
    }

    private static Optional<SolutionLine> of(ChessGame start, List<String> solution) {
        SolutionLine line = new SolutionLine(new ArrayList<>(List.of(start)), new ArrayList<>(), new ArrayList<>());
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

    ChessGame before(int index) {
        return positions.get(index);
    }

    ChessGame after(int index) {
        return positions.get(index + 1);
    }

    Move move(int index) {
        return moves.get(index);
    }

    Piece mover(int index) {
        return before(index).getPiece(moves.get(index).from);
    }

    /** The piece the move takes, also en passant, or null. */
    Piece taken(int index) {
        return SolutionMoves.capturedBy(before(index), moves.get(index));
    }

    Side solver() {
        return before(0).getSideToMove();
    }

    /** Whether the solution ends in mate. */
    String end() {
        return mate(positions.getLast()) ? "mate" : "other";
    }

    /** The kinds of piece the solver moves, and whether mate follows, for a Theme that is the whole solution. */
    static Optional<Found> movers(SolutionLine line) {
        Set<PieceType> movers = EnumSet.noneOf(PieceType.class);
        for (int index = 0; index < line.moves().size(); index += 2) {
            movers.add(line.mover(index).pieceType);
        }
        return Optional.of(new Found(line.moves().size(), movers.stream().map(SolutionMoves::letter)
                .map(String::valueOf).sorted().collect(Collectors.joining()) + "-" + line.end()));
    }

    static String letter(Piece piece) {
        return String.valueOf(SolutionMoves.letter(piece.pieceType));
    }

    static boolean mate(ChessGame game) {
        return game.isKingAttacked() && game.getLegalMoves().isEmpty();
    }

    /** Whether the piece is attacked, and undefended or attacked by a piece worth less. */
    static boolean badSpot(ChessGame game, Square square) {
        Piece piece = game.getPiece(square);
        List<Square> attackers = attackers(game, square, piece.side == Side.WHITE ? Side.BLACK : Side.WHITE);
        return !attackers.isEmpty() && (!defended(game, square) || attackers.stream().anyMatch(from ->
                SolutionMoves.value(game.getPiece(from).pieceType) < SolutionMoves.value(piece.pieceType)));
    }

    /** Whether the piece is defended, also by a piece that stands behind an attacker on its line. */
    static boolean defended(ChessGame game, Square square) {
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

    static List<Square> attackers(ChessGame game, Square square, Side side) {
        return game.getOccupiedSquares().stream().filter(from -> game.getPiece(from).side == side
                && SolutionMoves.Attacks.attackedBy(game, from).contains(square)).toList();
    }

    static boolean aligned(Square from, Square to) {
        int dx = Math.abs(from.x - to.x);
        int dy = Math.abs(from.y - to.y);
        return dx == 0 || dy == 0 || dx == dy;
    }
}
