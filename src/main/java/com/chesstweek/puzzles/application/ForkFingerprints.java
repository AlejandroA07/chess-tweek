package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Comparator;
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
 * The fork family of a Puzzle (Stage 9B, {@code docs/specs/pattern-families.md}): the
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

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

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
            Move move = SolutionMoves.legal(game, uci).orElse(null);
            if (move == null) {
                return new Result(Optional.empty(), pieces, solution.size());
            }
            captured.add(SolutionMoves.capturedBy(game, move));
            shapes.add(SolutionMoves.shape(game, move));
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
                    || (to.equals(forkSquare) && SolutionMoves.value(taken.pieceType) > SolutionMoves.value(forker.pieceType))) {
                return true;
            }
        }
        return false;
    }

    /** The worthwhile enemy pieces the piece on {@code from} attacks. */
    private static List<Square> targets(ChessGame game, Square from, Piece forker) {
        List<Square> targets = new ArrayList<>();
        for (Square attacked : SolutionMoves.Attacks.attackedBy(game, from)) {
            Piece target = game.getPiece(attacked);
            if (target == null || target.side == forker.side || SolutionMoves.value(target.pieceType) < 3) {
                continue;
            }
            if (target.pieceType == PieceType.KING
                    || SolutionMoves.value(target.pieceType) > SolutionMoves.value(forker.pieceType)
                    || !SolutionMoves.Attacks.isAttacked(game, attacked, target.side)) {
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
        key.append(SolutionMoves.letter(forker.pieceType));
        if (captures) {
            key.append('x');
        }
        key.append('-');
        targets.stream()
                .map(SolutionMoves::letter)
                .sorted(Comparator.comparingInt(TARGET_ORDER::indexOf))
                .forEach(key::append);
        if (mate) {
            key.append("-m");
        }
        return key.toString();
    }
}
