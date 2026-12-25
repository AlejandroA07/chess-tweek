package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;

import com.chesstweek.puzzles.api.PatternFamilies;

/**
 * The pin family of a Puzzle ({@code docs/specs/pattern-families.md}, decision 4): the solution's
 * moves up to the pin, the pinning piece, the pinned piece, and what the pin does, without squares,
 * so the same pattern anywhere on the board and for either colour is one family.
 *
 * <p>A pin is a solver's bishop, rook, or queen, an enemy piece, and the enemy king behind it on one
 * line. It counts after the solver's first move that leaves a pin of one of these kinds, whether that
 * move made the pin or it stood before:
 *
 * <ol>
 *   <li><b>Win</b> ({@code w}): the pinned piece cannot get away. It is worth more than the pinning
 *       piece, or it is undefended, cannot take the pinning piece, and would have moves off the line.
 *   <li><b>Hold</b> ({@code h}): the pinned piece attacks a solver's piece off the line that is worth
 *       more than it or undefended, and the pin keeps it from taking.
 * </ol>
 *
 * <p>When one move leaves several, a win comes before a hold, then the most valuable pinned piece,
 * then the least valuable pinning piece. The key is URL-safe: the moves as in
 * {@link ForkFingerprints}, including the one that leaves the pin, joined by {@code .} and ended by
 * {@code _}; then the pinning piece, {@code -}, the pinned piece, {@code -}, and the kind. Example:
 * {@code b_b-r-w}, a bishop move that pins a rook to its king and wins it. Any change that can change
 * a key must raise {@link #RULES_VERSION}.
 */
public final class PinFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    private PinFingerprints() {}

    /** The pin family of the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static ForkFingerprints.Result of(String positionFen, List<String> solution) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        Side solver = game.getSideToMove();
        List<String> shapes = new ArrayList<>();
        Optional<String> key = Optional.empty();
        for (int index = 0; index < solution.size(); index++) {
            Move move = SolutionMoves.legal(game, solution.get(index)).orElse(null);
            if (move == null) {
                return new ForkFingerprints.Result(Optional.empty(), pieces, solution.size());
            }
            if (key.isEmpty()) {
                shapes.add(SolutionMoves.shape(game, move));
            }
            game.playMove(move);
            if (index % 2 == 0 && key.isEmpty()) {
                key = usedPin(game, solver).map(pin -> String.join(".", shapes) + '_' + pin.key());
            }
        }
        return new ForkFingerprints.Result(
                key.filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH), pieces, solution.size());
    }

    /** The solver's pin that wins or holds a piece in this position, by the class order. */
    private static Optional<Pin> usedPin(ChessGame game, Side solver) {
        Side enemy = solver == Side.WHITE ? Side.BLACK : Side.WHITE;
        Square king = game.getSquares(Piece.fromPieceTypeAndSide(PieceType.KING, enemy)).iterator().next();
        List<Pin> pins = new ArrayList<>();
        for (int dx = -1; dx <= 1; dx++) {
            for (int dy = -1; dy <= 1; dy++) {
                if (dx != 0 || dy != 0) {
                    pin(game, solver, king, dx, dy).ifPresent(pins::add);
                }
            }
        }
        return pins.stream().min(Comparator.comparing((Pin pin) -> pin.wins() ? 0 : 1)
                .thenComparing(pin -> -SolutionMoves.value(pin.pinned()))
                .thenComparing(pin -> SolutionMoves.value(pin.pinner()))
                .thenComparing(Pin::pinner));
    }

    /** The pin on the line from the enemy king in one direction, when it wins or holds the piece. */
    private static Optional<Pin> pin(ChessGame game, Side solver, Square king, int dx, int dy) {
        Set<Square> line = new LinkedHashSet<>();
        Square pinnedSquare = null;
        for (int x = king.x + dx, y = king.y + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
            Square square = Square.fromCoordinates(x, y);
            line.add(square);
            Piece piece = game.getPiece(square);
            if (piece == null) {
                continue;
            }
            if (pinnedSquare == null) {
                if (piece.side == solver) {
                    return Optional.empty();
                }
                pinnedSquare = square;
                continue;
            }
            boolean slides = piece.pieceType == PieceType.QUEEN
                    || piece.pieceType == (dx == 0 || dy == 0 ? PieceType.ROOK : PieceType.BISHOP);
            if (piece.side != solver || !slides) {
                return Optional.empty();
            }
            PieceType pinned = game.getPiece(pinnedSquare).pieceType;
            if (cannotEscape(game, square, pinnedSquare, line)) {
                return Optional.of(new Pin(piece.pieceType, pinned, true));
            }
            return cannotTake(game, solver, pinnedSquare, line)
                    ? Optional.of(new Pin(piece.pieceType, pinned, false)) : Optional.empty();
        }
        return Optional.empty();
    }

    private static boolean cannotEscape(ChessGame game, Square pinner, Square pinned, Set<Square> line) {
        Piece piece = game.getPiece(pinned);
        if (SolutionMoves.value(piece.pieceType) > SolutionMoves.value(game.getPiece(pinner).pieceType)) {
            return true;
        }
        return !SolutionMoves.Attacks.isAttacked(game, pinned, piece.side)
                && !SolutionMoves.Attacks.attackedBy(game, pinned).contains(pinner)
                && reach(game, pinned).stream().anyMatch(square -> !line.contains(square));
    }

    private static boolean cannotTake(ChessGame game, Side solver, Square pinned, Set<Square> line) {
        int value = SolutionMoves.value(game.getPiece(pinned).pieceType);
        for (Square attacked : SolutionMoves.Attacks.attackedBy(game, pinned)) {
            Piece target = game.getPiece(attacked);
            if (target != null && target.side == solver && !line.contains(attacked)
                    && (SolutionMoves.value(target.pieceType) > value
                            || !SolutionMoves.Attacks.isAttacked(game, attacked, solver))) {
                return true;
            }
        }
        return false;
    }

    /** The squares a piece could move to if it were not pinned. */
    private static List<Square> reach(ChessGame game, Square from) {
        Piece piece = game.getPiece(from);
        List<Square> squares = new ArrayList<>();
        for (Square square : SolutionMoves.Attacks.attackedBy(game, from)) {
            Piece target = game.getPiece(square);
            if (target == null ? piece.pieceType != PieceType.PAWN : target.side != piece.side) {
                squares.add(square);
            }
        }
        int ahead = from.y + (piece.side == Side.WHITE ? 1 : -1);
        if (piece.pieceType == PieceType.PAWN && ahead >= 0 && ahead < 8) {
            Square push = Square.fromCoordinates(from.x, ahead);
            if (game.getPiece(push) == null) {
                squares.add(push);
            }
        }
        return squares;
    }

    private record Pin(PieceType pinner, PieceType pinned, boolean wins) {

        String key() {
            return SolutionMoves.letter(pinner) + "-" + SolutionMoves.letter(pinned) + (wins ? "-w" : "-h");
        }
    }
}
