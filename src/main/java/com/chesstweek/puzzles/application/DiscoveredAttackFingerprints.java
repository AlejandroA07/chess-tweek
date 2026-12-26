package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;

import com.chesstweek.puzzles.api.PatternFamilies;

/**
 * The discovered attack family of a Puzzle ({@code docs/specs/pattern-families.md}, decision 4): the
 * solution's moves up to the one that opens the line, the piece the line belongs to, the piece that
 * moved away, the piece attacked, and what the discovery does, without squares, so the same pattern
 * anywhere on the board and for either colour is one family.
 *
 * <p>As Lichess tags it, one of the solver's moves, castling aside, opens the line of a bishop, rook,
 * or queen, and one of these follows. The first such move counts:
 *
 * <ol>
 *   <li><b>Check</b> ({@code c}): the opened line gives check.
 *   <li><b>Double check</b> ({@code d}): it does, and the piece that moved gives check as well.
 *   <li><b>Attack</b> ({@code a}): the solver's next move takes a piece along the opened line, other
 *       than one the opponent has just moved there.
 * </ol>
 *
 * <p>The key is URL-safe: the moves as in {@link ForkFingerprints}, including the one that opens the
 * line, joined by {@code .} and ended by {@code _}; then the line's piece, the piece that moved, the
 * piece attacked, and the kind, joined by {@code -}. Example: {@code bxc_r-b-q-a}, a bishop that takes
 * with check and opens a rook's line to the queen. Any change that can change a key must raise
 * {@link #RULES_VERSION}.
 */
public final class DiscoveredAttackFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    private DiscoveredAttackFingerprints() {}

    /** The discovered attack family of the Puzzle at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String positionFen, List<String> solution) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        Side solver = game.getSideToMove();
        List<String> shapes = new ArrayList<>();
        Optional<String> key = Optional.empty();
        Move opening = null;
        PieceType opener = null;
        Move reply = null;
        for (int index = 0; index < solution.size(); index++) {
            Move move = SolutionMoves.legal(game, solution.get(index)).orElse(null);
            if (move == null) {
                return new PatternFingerprint(Optional.empty(), pieces, solution.size());
            }
            boolean solverMoves = index % 2 == 0;
            if (key.isEmpty() && solverMoves && opening != null && takesThrough(game, move, opening, reply)) {
                // The last shape is the opponent's reply, which comes after the line was opened.
                key = Optional.of(key(shapes.subList(0, shapes.size() - 1), game.getPiece(move.from).pieceType,
                        opener, game.getPiece(move.to).pieceType, 'a'));
            }
            if (key.isEmpty()) {
                shapes.add(SolutionMoves.shape(game, move));
            }
            PieceType moved = game.getPiece(move.from).pieceType;
            boolean castles = moved == PieceType.KING && Math.abs(move.from.x - move.to.x) == 2;
            game.playMove(move);
            if (!solverMoves) {
                reply = move;
                continue;
            }
            opening = castles ? null : move;
            opener = moved;
            if (key.isEmpty() && !castles) {
                key = discoveredCheck(game, solver, move, moved, shapes);
            }
        }
        return new PatternFingerprint(
                key.filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH), pieces, solution.size());
    }

    private static Optional<String> discoveredCheck(
            ChessGame game, Side solver, Move move, PieceType moved, List<String> shapes) {
        if (!game.isKingAttacked()) {
            return Optional.empty();
        }
        Side enemy = solver == Side.WHITE ? Side.BLACK : Side.WHITE;
        Square king = game.getSquares(Piece.fromPieceTypeAndSide(PieceType.KING, enemy)).iterator().next();
        PieceType line = null;
        boolean movedChecks = false;
        for (Square from : game.getOccupiedSquares()) {
            Piece piece = game.getPiece(from);
            if (piece.side == solver && SolutionMoves.Attacks.attackedBy(game, from).contains(king)) {
                if (from.equals(move.to)) {
                    movedChecks = true;
                } else {
                    line = piece.pieceType;
                }
            }
        }
        return line == null ? Optional.empty()
                : Optional.of(key(shapes, line, moved, PieceType.KING, movedChecks ? 'd' : 'c'));
    }

    /** Whether this capture runs along the line that the solver's previous move opened. */
    private static boolean takesThrough(ChessGame game, Move move, Move opening, Move reply) {
        return game.getPiece(move.to) != null && !reply.to.equals(move.to)
                && !move.from.equals(opening.to) && !move.to.equals(opening.to)
                && SolutionMoves.slides(game.getPiece(move.from).pieceType)
                && SolutionMoves.between(move.from, opening.from, move.to);
    }

    private static String key(List<String> moves, PieceType line, PieceType moved, PieceType target, char kind) {
        return String.join(".", moves) + '_' + SolutionMoves.letter(line) + '-' + SolutionMoves.letter(moved)
                + '-' + SolutionMoves.letter(target) + '-' + kind;
    }
}
