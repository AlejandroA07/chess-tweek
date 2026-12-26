package com.chesstweek.puzzles.application;

import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

/** What the pattern fingerprints share: a solution's moves without their squares, and attacks. */
final class SolutionMoves {

    private SolutionMoves() {}

    /** One move without its squares: piece, capture, promotion, and check. */
    static String shape(ChessGame game, Move move) {
        Piece piece = game.getPiece(move.from);
        StringBuilder shape = new StringBuilder();
        if (piece.pieceType == PieceType.KING && Math.abs(move.from.x - move.to.x) == 2) {
            shape.append('o');
        } else {
            shape.append(letter(piece.pieceType));
            if (capturedBy(game, move) != null) {
                shape.append('x');
            }
            if (move.promotion != null) {
                shape.append('=').append(letter(move.promotion));
            }
        }
        ChessGame after = game.clone();
        after.playMove(move);
        if (after.isKingAttacked()) {
            shape.append('c');
        }
        return shape.toString();
    }

    /** The piece a move captures, including a pawn taken en passant, or null. */
    static Piece capturedBy(ChessGame game, Move move) {
        Piece target = game.getPiece(move.to);
        if (target != null) {
            return target;
        }
        Piece mover = game.getPiece(move.from);
        if (mover.pieceType == PieceType.PAWN && move.from.x != move.to.x) {
            return game.getPiece(Square.fromCoordinates(move.to.x, move.from.y));
        }
        return null;
    }

    static Optional<Move> legal(ChessGame game, String uci) {
        try {
            Move move = game.getMove(NotationType.UCI, uci);
            return move != null && game.isLegalMove(move) ? Optional.of(move) : Optional.empty();
        } catch (RuntimeException exception) {
            return Optional.empty();
        }
    }

    static char letter(PieceType type) {
        return switch (type) {
            case PAWN -> 'p';
            case KNIGHT -> 'n';
            case BISHOP -> 'b';
            case ROOK -> 'r';
            case QUEEN -> 'q';
            case KING -> 'k';
        };
    }

    static int value(PieceType type) {
        return switch (type) {
            case PAWN -> 1;
            case KNIGHT, BISHOP -> 3;
            case ROOK -> 5;
            case QUEEN -> 9;
            case KING -> 100;
        };
    }

    /** Whether a piece moves along lines. */
    static boolean slides(PieceType type) {
        return type == PieceType.BISHOP || type == PieceType.ROOK || type == PieceType.QUEEN;
    }

    /** Whether {@code square} lies on the line a sliding move crosses. */
    static boolean between(Square from, Square square, Square to) {
        int dx = Integer.signum(to.x - from.x);
        int dy = Integer.signum(to.y - from.y);
        for (int x = from.x + dx, y = from.y + dy; x != to.x || y != to.y; x += dx, y += dy) {
            if (x == square.x && y == square.y) {
                return true;
            }
        }
        return false;
    }

    /**
     * Geometric attacks: which squares a piece attacks, ignoring pins and whose move it is. The same
     * geometry as the Game Review's tactic labels, which another module owns.
     */
    static final class Attacks {

        private static final int[][] KNIGHT = {{1, 2}, {2, 1}, {2, -1}, {1, -2}, {-1, -2}, {-2, -1}, {-2, 1}, {-1, 2}};
        private static final int[][] KING = {{1, 0}, {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}, {0, -1}, {1, -1}};
        private static final int[][] DIAGONAL = {{1, 1}, {1, -1}, {-1, 1}, {-1, -1}};
        private static final int[][] STRAIGHT = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};

        private Attacks() {}

        /** Whether any piece of {@code defender} attacks {@code square}. */
        static boolean isAttacked(ChessGame game, Square square, Side defender) {
            for (Square from : game.getOccupiedSquares()) {
                Piece piece = game.getPiece(from);
                if (piece.side == defender && !from.equals(square) && attackedBy(game, from).contains(square)) {
                    return true;
                }
            }
            return false;
        }

        /** Every square the piece on {@code from} attacks. */
        static Set<Square> attackedBy(ChessGame game, Square from) {
            Piece piece = game.getPiece(from);
            Set<Square> squares = new LinkedHashSet<>();
            if (piece == null) {
                return squares;
            }
            switch (piece.pieceType) {
                case PAWN -> {
                    int direction = piece.side == Side.WHITE ? 1 : -1;
                    add(squares, from.x - 1, from.y + direction);
                    add(squares, from.x + 1, from.y + direction);
                }
                case KNIGHT -> steps(squares, from, KNIGHT);
                case KING -> steps(squares, from, KING);
                case BISHOP -> rays(game, squares, from, DIAGONAL);
                case ROOK -> rays(game, squares, from, STRAIGHT);
                case QUEEN -> {
                    rays(game, squares, from, DIAGONAL);
                    rays(game, squares, from, STRAIGHT);
                }
            }
            return squares;
        }

        private static void steps(Set<Square> squares, Square from, int[][] offsets) {
            for (int[] offset : offsets) {
                add(squares, from.x + offset[0], from.y + offset[1]);
            }
        }

        private static void rays(ChessGame game, Set<Square> squares, Square from, int[][] directions) {
            for (int[] direction : directions) {
                int x = from.x + direction[0];
                int y = from.y + direction[1];
                while (x >= 0 && x < 8 && y >= 0 && y < 8) {
                    Square square = Square.fromCoordinates(x, y);
                    squares.add(square);
                    if (game.getPiece(square) != null) {
                        break;
                    }
                    x += direction[0];
                    y += direction[1];
                }
            }
        }

        private static void add(Set<Square> squares, int x, int y) {
            if (x >= 0 && x < 8 && y >= 0 && y < 8) {
                squares.add(Square.fromCoordinates(x, y));
            }
        }
    }
}
