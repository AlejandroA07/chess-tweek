package com.chesstweek.training.internal.families;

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
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.training.PatternFamilies;

/**
 * The fork family of a Puzzle (Stage 9B, {@code docs/planning/17-pattern-families.md}): the
 * solution's moves before the fork, the forking piece, and what it forks, without squares, so the
 * same pattern anywhere on the board and for either colour is one family.
 *
 * <p>A fork is the solver's first move that lands a piece attacking at least two enemy pieces worth
 * a knight or more, each the king, worth more than the forking piece, or undefended (the Game Review
 * fork test), and that is then followed by one of:
 *
 * <ol>
 *   <li>the solver capturing on one of those squares;
 *   <li>the solver capturing, on the fork square, a piece worth more than the forking piece;
 *   <li>mate at the end of the solution, when the fork gave check (a family of its own);
 *   <li>nothing: the fork is the solution's last move.
 * </ol>
 *
 * <p>The key is URL-safe. Each move before the fork is its piece ({@code p n b r q k}, or {@code o}
 * for castling), then {@code x} for a capture, {@code =} and the piece for a promotion, and
 * {@code c} for check; moves are joined by {@code .} and end with {@code _}. The fork follows: the
 * forking piece, {@code x} when it captures, {@code -}, and the targets from the most valuable
 * ({@code k q r b n}), then {@code -m} when it wins by mate. Examples: {@code n-kq}, a knight forking
 * king and queen at once; {@code qxc.kx_n-kq}, a queen sacrifice with check, the king taking, then
 * the knight fork. Any change that can change a key must raise {@link #RULES_VERSION}.
 */
public final class ForkFingerprints {

    /**
     * The version of these rules; stored fingerprints of an older version are computed again, and
     * the packages rebuilt. 2: the same keys, raised so that families built as exact patterns are
     * rebuilt once as one family per forking piece.
     */
    public static final int RULES_VERSION = 2;

    /** The longest key stored; a longer lead-in (far beyond any measured Puzzle) has no family. */
    public static final int MAX_KEY_LENGTH = PatternFamilies.MAX_FAMILY_KEY_LENGTH;

    private static final String TARGET_ORDER = "kqrbn";

    private ForkFingerprints() {}

    /** A Puzzle's family key (empty without a fork), its pieces on the board, and its solution length. */
    public record Result(Optional<String> familyKey, int pieces, int plies) {}

    /** The fork family of the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static Result of(String positionFen, List<String> solution) {
        ChessGame start = new ChessGame(positionFen);
        int pieces = start.getOccupiedSquares().size();
        List<Move> moves = new ArrayList<>();
        List<Piece> captured = new ArrayList<>();
        List<String> shapes = new ArrayList<>();
        ChessGame game = start.clone();
        for (String uci : solution) {
            Move move = legal(game, uci).orElse(null);
            if (move == null) {
                return new Result(Optional.empty(), pieces, solution.size());
            }
            captured.add(capturedBy(game, move));
            shapes.add(shape(game, move));
            moves.add(move);
            game.playMove(move);
        }
        boolean endsInMate = game.getLegalMoves().isEmpty() && game.isKingAttacked();
        Side solver = start.getSideToMove();
        ChessGame replay = start.clone();
        for (int index = 0; index < moves.size(); index++) {
            Move candidate = moves.get(index);
            replay.playMove(candidate);
            if (index % 2 != 0) {
                continue;
            }
            Piece forker = replay.getPiece(candidate.to);
            if (forker == null || forker.side != solver) {
                continue;
            }
            List<Square> targets = targets(replay, candidate.to, forker);
            if (targets.size() < 2) {
                continue;
            }
            List<PieceType> types = targets.stream().map(square -> replay.getPiece(square).pieceType).toList();
            boolean mate = false;
            if (!gained(moves, captured, index, targets, forker)) {
                if (types.contains(PieceType.KING) && endsInMate) {
                    mate = true;
                } else if (index != moves.size() - 1) {
                    continue;
                }
            }
            String key = key(shapes.subList(0, index), forker, captured.get(index) != null, types, mate);
            return new Result(key.length() <= MAX_KEY_LENGTH ? Optional.of(key) : Optional.empty(),
                    pieces, moves.size());
        }
        return new Result(Optional.empty(), pieces, moves.size());
    }

    /** Rules 1 and 2: a later solver capture on a target, or of a more valuable piece on the fork square. */
    private static boolean gained(
            List<Move> moves, List<Piece> captured, int fork, List<Square> targets, Piece forker) {
        Square forkSquare = moves.get(fork).to;
        for (int later = fork + 2; later < moves.size(); later += 2) {
            Piece taken = captured.get(later);
            if (taken == null) {
                continue;
            }
            Square to = moves.get(later).to;
            if (targets.contains(to)
                    || (to.equals(forkSquare) && value(taken.pieceType) > value(forker.pieceType))) {
                return true;
            }
        }
        return false;
    }

    /** The worthwhile enemy pieces the piece on {@code from} attacks. */
    private static List<Square> targets(ChessGame game, Square from, Piece forker) {
        List<Square> targets = new ArrayList<>();
        for (Square attacked : Attacks.attackedBy(game, from)) {
            Piece target = game.getPiece(attacked);
            if (target == null || target.side == forker.side || value(target.pieceType) < 3) {
                continue;
            }
            if (target.pieceType == PieceType.KING
                    || value(target.pieceType) > value(forker.pieceType)
                    || !Attacks.isAttacked(game, attacked, target.side)) {
                targets.add(attacked);
            }
        }
        return targets;
    }

    private static String key(
            List<String> leadIn, Piece forker, boolean captures, List<PieceType> targets, boolean mate) {
        StringBuilder key = new StringBuilder();
        if (!leadIn.isEmpty()) {
            key.append(String.join(".", leadIn)).append('_');
        }
        key.append(letter(forker.pieceType));
        if (captures) {
            key.append('x');
        }
        key.append('-');
        targets.stream()
                .map(ForkFingerprints::letter)
                .sorted(Comparator.comparingInt(TARGET_ORDER::indexOf))
                .forEach(key::append);
        if (mate) {
            key.append("-m");
        }
        return key.toString();
    }

    /** One move without its squares: piece, capture, promotion, and check. */
    private static String shape(ChessGame game, Move move) {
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
    private static Piece capturedBy(ChessGame game, Move move) {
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

    private static Optional<Move> legal(ChessGame game, String uci) {
        try {
            Move move = game.getMove(NotationType.UCI, uci);
            return move != null && game.isLegalMove(move) ? Optional.of(move) : Optional.empty();
        } catch (RuntimeException exception) {
            return Optional.empty();
        }
    }

    private static char letter(PieceType type) {
        return switch (type) {
            case PAWN -> 'p';
            case KNIGHT -> 'n';
            case BISHOP -> 'b';
            case ROOK -> 'r';
            case QUEEN -> 'q';
            case KING -> 'k';
        };
    }

    private static int value(PieceType type) {
        return switch (type) {
            case PAWN -> 1;
            case KNIGHT, BISHOP -> 3;
            case ROOK -> 5;
            case QUEEN -> 9;
            case KING -> 100;
        };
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
