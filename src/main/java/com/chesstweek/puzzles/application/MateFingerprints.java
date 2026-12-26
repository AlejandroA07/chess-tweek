package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;

import com.chesstweek.puzzles.api.PatternFamilies;

/**
 * The pattern of a Puzzle that Lichess tags with a named mate ({@code docs/specs/pattern-families.md},
 * decision 15): the solution's moves before the mate, the piece that mates, and the pieces that help it,
 * without squares, so the same mate anywhere on the board and for either colour has one key. The Theme
 * names the family, so the same rules serve every named mate.
 *
 * <p>The piece that mates is the last move's piece when it gives check, or else the piece it uncovers. A
 * piece helps when it gives check too, or guards a square next to the king that the mating piece leaves
 * open to him; a piece that protects the mating piece next to the king is one of those.
 *
 * <p>The key is URL-safe: the moves as in {@link ForkFingerprints}, without the mating move, joined by
 * {@code .} and ended by {@code _} (left out when there are none); then the mating piece, {@code -}, and the kinds of
 * piece that help, or {@code alone}. Examples: {@code n-alone}, a smothered mate in one, and
 * {@code qxc.rx_r-b}, a queen sacrifice before a rook mates with a bishop. Any change that can change a
 * key must raise {@link #RULES_VERSION}.
 */
public final class MateFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    private MateFingerprints() {}

    /** The mate of the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String positionFen, List<String> solution) {
        ChessGame game = new ChessGame(positionFen);
        int pieces = game.getOccupiedSquares().size();
        List<String> shapes = new ArrayList<>();
        Move last = null;
        for (String uci : solution) {
            Move move = SolutionMoves.legal(game, uci).orElse(null);
            if (move == null) {
                return new PatternFingerprint(Optional.empty(), pieces, solution.size());
            }
            shapes.add(SolutionMoves.shape(game, move));
            game.playMove(move);
            last = move;
        }
        if (last == null || !game.isKingAttacked() || !game.getLegalMoves().isEmpty()) {
            return new PatternFingerprint(Optional.empty(), pieces, solution.size());
        }
        String before = String.join(".", shapes.subList(0, shapes.size() - 1));
        String key = (before.isEmpty() ? "" : before + '_') + mate(game, last);
        return new PatternFingerprint(
                Optional.of(key).filter(value -> value.length() <= PatternFamilies.MAX_FAMILY_KEY_LENGTH),
                pieces, solution.size());
    }

    /** The mating piece and its helpers in a position that is mate. */
    private static String mate(ChessGame game, Move last) {
        Side mated = game.getSideToMove();
        Square king = game.getSquares(Piece.fromPieceTypeAndSide(PieceType.KING, mated)).iterator().next();
        Set<Square> checking = game.getSquaresAttackingKing();
        Square mating = checking.contains(last.to) ? last.to : checking.iterator().next();
        Set<Square> open = SolutionMoves.Attacks.attackedBy(game, king);
        open.removeIf(square -> game.getPiece(square) != null && game.getPiece(square).side == mated);
        open.removeAll(guarded(game, mating, king));
        Set<PieceType> helpers = EnumSet.noneOf(PieceType.class);
        for (Square from : game.getOccupiedSquares()) {
            Piece piece = game.getPiece(from);
            if (piece.side != mated && !from.equals(mating)
                    && (checking.contains(from) || guarded(game, from, king).stream().anyMatch(open::contains))) {
                helpers.add(piece.pieceType);
            }
        }
        return SolutionMoves.letter(game.getPiece(mating).pieceType) + "-" + (helpers.isEmpty() ? "alone"
                : helpers.stream().map(SolutionMoves::letter).map(String::valueOf).sorted()
                        .collect(Collectors.joining()));
    }

    /** The squares a piece attacks, and the one behind the king when it gives check along a line. */
    private static Set<Square> guarded(ChessGame game, Square from, Square king) {
        Set<Square> squares = SolutionMoves.Attacks.attackedBy(game, from);
        if (squares.contains(king) && SolutionMoves.slides(game.getPiece(from).pieceType)) {
            int x = king.x + Integer.signum(king.x - from.x);
            int y = king.y + Integer.signum(king.y - from.y);
            if (x >= 0 && x < 8 && y >= 0 && y < 8) {
                squares.add(Square.fromCoordinates(x, y));
            }
        }
        return squares;
    }
}
