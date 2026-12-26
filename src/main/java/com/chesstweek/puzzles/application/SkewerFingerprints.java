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
 * The skewer family of a Puzzle ({@code docs/specs/pattern-families.md}, decision 4): the solution's
 * moves up to the skewer, the skewering piece, the piece in front, and the piece behind it, without
 * squares, so the same pattern anywhere on the board and for either colour is one family.
 *
 * <p>A skewer is found where it pays, as Lichess tags it: the solver's bishop, rook, or queen takes a
 * piece through the square the opponent's last move left. The piece that moved away is worth more
 * than the piece taken (the king most of all), and the piece taken is undefended or worth more than
 * a piece that attacks it. The first such capture counts, unless it gives mate. The skewer itself is
 * the solver's move before it, which can also be a move that uncovers or follows an older line.
 *
 * <p>The key is URL-safe: the moves as in {@link ForkFingerprints}, up to that move, joined by
 * {@code .} and ended by {@code _}; then the skewering piece, {@code -}, the piece in front,
 * {@code -}, and the piece behind. Example: {@code rc_r-k-q}, a rook check that wins the queen behind
 * the king. Any change that can change a key must raise {@link #RULES_VERSION}.
 */
public final class SkewerFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    private SkewerFingerprints() {}

    /** The skewer family of the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String positionFen, List<String> solution) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        List<String> shapes = new ArrayList<>();
        Optional<String> key = Optional.empty();
        Move reply = null;
        PieceType replied = null;
        for (int index = 0; index < solution.size(); index++) {
            Move move = SolutionMoves.legal(game, solution.get(index)).orElse(null);
            if (move == null) {
                return new PatternFingerprint(Optional.empty(), pieces, solution.size());
            }
            if (key.isEmpty() && index % 2 == 0 && reply != null && wins(game, move, reply, replied)) {
                // The last shape is the opponent's reply, which comes after the skewer.
                key = Optional.of(String.join(".", shapes.subList(0, shapes.size() - 1)) + '_'
                        + SolutionMoves.letter(game.getPiece(move.from).pieceType) + '-'
                        + SolutionMoves.letter(replied) + '-'
                        + SolutionMoves.letter(game.getPiece(move.to).pieceType));
            }
            if (key.isEmpty()) {
                shapes.add(SolutionMoves.shape(game, move));
            }
            reply = move;
            replied = game.getPiece(move.from).pieceType;
            game.playMove(move);
        }
        return new PatternFingerprint(
                key.filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH), pieces, solution.size());
    }

    /** Whether this move takes the piece that stood behind the one the opponent just moved away. */
    private static boolean wins(ChessGame game, Move move, Move reply, PieceType front) {
        Piece slider = game.getPiece(move.from);
        Piece behind = game.getPiece(move.to);
        if (behind == null || !slides(slider.pieceType) || reply.to.equals(move.to)
                || !between(move.from, reply.from, move.to)
                || SolutionMoves.value(front) <= SolutionMoves.value(behind.pieceType)
                || !loose(game, move.to, slider.side)) {
            return false;
        }
        ChessGame after = game.clone();
        after.playMove(move);
        return !after.isKingAttacked() || !after.getLegalMoves().isEmpty();
    }

    private static boolean slides(PieceType type) {
        return type == PieceType.BISHOP || type == PieceType.ROOK || type == PieceType.QUEEN;
    }

    /** Whether {@code square} lies on the line a sliding move crosses. */
    private static boolean between(Square from, Square square, Square to) {
        int dx = Integer.signum(to.x - from.x);
        int dy = Integer.signum(to.y - from.y);
        for (int x = from.x + dx, y = from.y + dy; x != to.x || y != to.y; x += dx, y += dy) {
            if (x == square.x && y == square.y) {
                return true;
            }
        }
        return false;
    }

    /** Whether the piece on {@code square} is undefended, or attacked by a piece worth less. */
    private static boolean loose(ChessGame game, Square square, Side attacker) {
        Piece piece = game.getPiece(square);
        if (!SolutionMoves.Attacks.isAttacked(game, square, piece.side)) {
            return true;
        }
        return game.getOccupiedSquares().stream().anyMatch(from -> {
            Piece other = game.getPiece(from);
            return other.side == attacker
                    && SolutionMoves.value(other.pieceType) < SolutionMoves.value(piece.pieceType)
                    && SolutionMoves.Attacks.attackedBy(game, from).contains(square);
        });
    }
}
