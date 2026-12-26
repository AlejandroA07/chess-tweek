package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.board.Piece;
import io.github.wolfraam.chessgame.board.PieceType;
import io.github.wolfraam.chessgame.board.Side;
import io.github.wolfraam.chessgame.board.Square;
import io.github.wolfraam.chessgame.move.Move;

import com.chesstweek.puzzles.application.SolutionLine.Found;

/**
 * The patterns of Lichess's advanced Themes, one family each ({@code docs/specs/pattern-families.md},
 * decision 17). As in {@link MotifFingerprints}, each pattern is found where Lichess finds the Theme and says
 * which pieces are in it, without squares:
 *
 * <ul>
 *   <li>{@code attraction}: the piece offered and the piece lured ({@code r-k});
 *   <li>{@code clearance}: the piece that moves away and the piece that uses the line ({@code n-q});
 *   <li>{@code collinearMove}: the piece that moves and the piece it stays in line with ({@code r-q});
 *   <li>{@code defensiveMove}: the piece that moves, and whether it answers a check ({@code k-check}) or is
 *       the quiet last move ({@code r-quiet});
 *   <li>{@code deflection}: the piece that pulls, the piece pulled away, and the piece it guarded, or
 *       {@code promotion} ({@code r-k-q});
 *   <li>{@code discoveredCheck}: the piece that moves and the piece that gives check ({@code n-r});
 *   <li>{@code interference}: the piece that steps in, the piece it blocks, and the piece that was guarded
 *       ({@code n-r-q}), after {@code own-} when the opponent blocks their own piece;
 *   <li>{@code intermezzo}: the in-between move, with {@code c} for a check or else {@code x} for a capture,
 *       and the piece taken next ({@code qc-n});
 *   <li>{@code quietMove}: the piece that moves, and whether mate follows ({@code r-mate});
 *   <li>{@code xRayAttack}: the piece that attacks and the piece it attacks through ({@code r-q});
 *   <li>{@code zugzwang}: the kinds of piece the solver moves, and whether mate follows ({@code kp-other}),
 *       because Lichess finds zugzwang with an engine and not in the moves.
 * </ul>
 *
 * <p>The moves in the key are those before the pattern; for a zugzwang, the whole solution. Any change that
 * can change a key must raise {@link #RULES_VERSION}.
 */
public final class AdvancedThemeFingerprints {

    /** The version of these rules; stored fingerprints of an older version are computed again. */
    public static final int RULES_VERSION = 1;

    /** The fewest legal moves that leave a choice, so that a defensive move is worth finding. */
    private static final int CHOICE = 3;

    private static final Map<String, Function<SolutionLine, Optional<Found>>> RULES = Map.ofEntries(
            Map.entry("attraction", AdvancedThemeFingerprints::attraction),
            Map.entry("clearance", AdvancedThemeFingerprints::clearance),
            Map.entry("collinearMove", AdvancedThemeFingerprints::collinearMove),
            Map.entry("defensiveMove", AdvancedThemeFingerprints::defensiveMove),
            Map.entry("deflection", AdvancedThemeFingerprints::deflection),
            Map.entry("discoveredCheck", AdvancedThemeFingerprints::discoveredCheck),
            Map.entry("interference", AdvancedThemeFingerprints::interference),
            Map.entry("intermezzo", AdvancedThemeFingerprints::intermezzo),
            Map.entry("quietMove", AdvancedThemeFingerprints::quietMove),
            Map.entry("xRayAttack", AdvancedThemeFingerprints::xRayAttack),
            Map.entry("zugzwang", SolutionLine::movers));

    private AdvancedThemeFingerprints() {}

    /** The {@code theme}'s pattern in the Puzzle that starts at {@code positionFen} with {@code solution} in UCI. */
    public static PatternFingerprint of(String theme, String positionFen, List<String> solution) {
        return SolutionLine.fingerprint(positionFen, solution, RULES.get(theme));
    }

    /** A king, queen, or rook takes the offered piece and is attacked there; unless the king, it is taken. */
    private static Optional<Found> attraction(SolutionLine line) {
        for (int index = 0; index + 2 < line.moves().size(); index += 2) {
            Square offered = line.move(index).to;
            Piece lured = line.mover(index + 1);
            if (!line.move(index + 1).to.equals(offered) || SolutionMoves.value(lured.pieceType) < 5
                    || !attacked(line.after(index + 2), line.move(index + 2).to).contains(offered)) {
                continue;
            }
            if (lured.pieceType == PieceType.KING
                    || (index + 4 < line.moves().size() && line.move(index + 4).to.equals(offered))) {
                return found(index, line.mover(index), lured);
            }
        }
        return Optional.empty();
    }

    /** The solver moves a piece out of the way, and next a line piece goes to or through its square. */
    private static Optional<Found> clearance(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Move using = line.move(index);
            Move clearing = line.move(index - 2);
            if (line.before(index).getPiece(using.to) == null
                    && SolutionMoves.slides(line.after(index).getPiece(using.to).pieceType)
                    && clearing.promotion == null
                    && !clearing.to.equals(using.from) && !clearing.to.equals(using.to)
                    && !line.before(index).isKingAttacked()
                    && !(line.after(index).isKingAttacked() && line.mover(index - 1).pieceType == PieceType.KING)
                    && (clearing.from.equals(using.to) || onLine(using.from, clearing.from, using.to))
                    && (line.before(index - 2).getPiece(clearing.to) == null
                            || SolutionLine.badSpot(line.after(index - 2), clearing.to))) {
                return found(index - 2, line.mover(index - 2), line.mover(index));
            }
        }
        return Optional.empty();
    }

    /** A line piece moves along the line of an enemy line piece that it could have taken. */
    private static Optional<Found> collinearMove(SolutionLine line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            Move move = line.move(index);
            ChessGame before = line.before(index);
            Piece mover = line.mover(index);
            if (!SolutionMoves.slides(mover.pieceType) || line.taken(index) != null) {
                continue;
            }
            for (Square square : attacked(before, move.from)) {
                Piece facing = before.getPiece(square);
                PieceType otherLines = move.from.x == square.x || move.from.y == square.y
                        ? PieceType.BISHOP : PieceType.ROOK;
                if (facing != null && facing.side != mover.side && SolutionMoves.slides(facing.pieceType)
                        && facing.pieceType != otherLines && sameLine(move.from, square, move.to)
                        && before.isLegalMove(new Move(move.from, square))) {
                    return found(index, mover, facing);
                }
            }
        }
        return Optional.empty();
    }

    /** Quiet moves from the start until one answers a check, or else a quiet last move, with other moves to choose. */
    private static Optional<Found> defensiveMove(SolutionLine line) {
        int last = (line.moves().size() - 1) / 2 * 2;
        for (int index = 0; index <= last; index += 2) {
            if (line.after(index).isKingAttacked() || line.taken(index) != null
                    || line.before(index).getLegalMoves().size() < CHOICE) {
                break;
            }
            if (line.before(index).isKingAttacked()) {
                return Optional.of(new Found(index, SolutionLine.letter(line.mover(index)) + "-check"));
            }
        }
        return line.before(last).getLegalMoves().size() >= CHOICE && threatensNothing(line, last)
                ? Optional.of(new Found(last, SolutionLine.letter(line.mover(last))
                        + (line.before(last).isKingAttacked() ? "-check" : "-quiet")))
                : Optional.empty();
    }

    /** The opponent's piece takes the solver's or answers a check, and leaves what it guarded or stopped. */
    private static Optional<Found> deflection(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Move taking = line.move(index);
            Move pulled = line.move(index - 1);
            Move pulling = line.move(index - 2);
            Square square = taking.to;
            Piece won = line.before(index).getPiece(square);
            boolean promotes = taking.promotion != null;
            if ((won == null && !promotes) || square.equals(pulled.to) || square.equals(pulling.to)
                    || (won != null && SolutionMoves.value(won.pieceType)
                            > SolutionMoves.value(line.after(index).getPiece(square).pieceType))) {
                continue;
            }
            ChessGame between = line.after(index - 2);
            Piece first = line.before(index - 2).getPiece(pulling.to);
            Set<Square> guarded = attacked(between, pulled.from);
            // Lichess compares the first capture's value with the rank of the piece that took it.
            boolean offered = first == null
                    || SolutionMoves.value(first.pieceType) < rank(between.getPiece(pulling.to).pieceType);
            if (offered && (pulled.to.equals(pulling.to) || between.isKingAttacked())
                    && (guarded.contains(square)
                            || (promotes && square.x == pulled.from.x && guarded.contains(taking.from)))
                    && !attacked(line.before(index), pulled.to).contains(square)) {
                return Optional.of(new Found(index - 2, SolutionLine.letter(line.mover(index - 2)) + "-"
                        + SolutionLine.letter(line.mover(index - 1)) + "-"
                        + (promotes ? "promotion" : SolutionLine.letter(won))));
            }
        }
        return Optional.empty();
    }

    /** A check by a piece other than the one that moves, also when both give check. */
    private static Optional<Found> discoveredCheck(SolutionLine line) {
        for (int index = 0; index < line.moves().size(); index += 2) {
            ChessGame after = line.after(index);
            Square moved = line.move(index).to;
            Optional<Square> behind = !after.isKingAttacked() ? Optional.empty()
                    : after.getSquaresAttackingKing().stream().filter(square -> !square.equals(moved)).findFirst();
            if (behind.isPresent()) {
                return found(index, line.mover(index), after.getPiece(behind.get()));
            }
        }
        return Optional.empty();
    }

    /** The solver takes a piece whose guard, a line piece, was just blocked by either side. */
    private static Optional<Found> interference(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Square square = line.move(index).to;
            Piece won = line.before(index).getPiece(square);
            if (won == null || SolutionLine.defended(line.before(index), square)) {
                continue;
            }
            Optional<Found> own = blocked(line, index, index - 1, won);
            if (own.isPresent()) {
                return own;
            }
            if (!square.equals(line.move(index - 1).to)) {
                Optional<Found> solvers = blocked(line, index, index - 2, won);
                if (solvers.isPresent()) {
                    return solvers;
                }
            }
        }
        return Optional.empty();
    }

    private static Optional<Found> blocked(SolutionLine line, int taking, int blocking, Piece won) {
        ChessGame before = line.before(blocking);
        Square square = line.move(taking).to;
        for (Square guard : SolutionLine.attackers(before, square, won.side)) {
            Piece guarding = before.getPiece(guard);
            if (SolutionMoves.slides(guarding.pieceType)
                    && SolutionMoves.between(guard, line.move(blocking).to, square)) {
                return Optional.of(new Found(taking - 2, (blocking % 2 == 0 ? "" : "own-")
                        + SolutionLine.letter(line.mover(blocking)) + "-" + SolutionLine.letter(guarding) + "-"
                        + SolutionLine.letter(won)));
            }
        }
        return Optional.empty();
    }

    /** The solver could take at once, plays another move first, and then takes. */
    private static Optional<Found> intermezzo(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Move taking = line.move(index);
            Piece taken = line.taken(index);
            Move first = line.move(index - 2);
            if (taken == null || first.to.equals(taking.to)
                    || attacked(line.after(index - 2), line.move(index - 1).from).contains(taking.to)) {
                continue;
            }
            if (line.before(index - 2).getPiece(taking.to) == null || !line.before(index - 2).isLegalMove(taking)) {
                return Optional.empty();
            }
            String kind = line.after(index - 2).isKingAttacked() ? "c" : line.taken(index - 2) == null ? "" : "x";
            return Optional.of(new Found(index - 2, SolutionLine.letter(line.mover(index - 2)) + kind + "-"
                    + SolutionLine.letter(taken)));
        }
        return Optional.empty();
    }

    /** A move before the last that neither checks, takes, nor threatens, by a piece other than the king. */
    private static Optional<Found> quietMove(SolutionLine line) {
        for (int index = 0; index < line.moves().size() - 1; index += 2) {
            if (!line.before(index).isKingAttacked() && line.mover(index).pieceType != PieceType.KING
                    && threatensNothing(line, index)) {
                return Optional.of(new Found(index, SolutionLine.letter(line.mover(index)) + "-" + line.end()));
            }
        }
        return Optional.empty();
    }

    /** An exchange on one square, where the last piece to take stood behind the opponent's taking piece. */
    private static Optional<Found> xRayAttack(SolutionLine line) {
        for (int index = 2; index < line.moves().size(); index += 2) {
            Move taking = line.move(index);
            Move reply = line.move(index - 1);
            if (line.taken(index) != null && reply.to.equals(taking.to) && line.move(index - 2).to.equals(taking.to)
                    && line.mover(index - 1).pieceType != PieceType.KING
                    && onLine(taking.from, reply.from, taking.to)) {
                return found(index - 2, line.mover(index), line.mover(index - 1));
            }
        }
        return Optional.empty();
    }

    /** No check, no capture, no enemy piece attacked, and no pawn pushed to the last three ranks. */
    private static boolean threatensNothing(SolutionLine line, int index) {
        Move move = line.move(index);
        ChessGame after = line.after(index);
        boolean advanced = line.mover(index).pieceType == PieceType.PAWN
                && (line.solver() == Side.WHITE ? move.to.y > 4 : move.to.y < 3);
        return !advanced && !after.isKingAttacked() && line.taken(index) == null
                && attacked(after, move.to).stream().map(after::getPiece)
                        .noneMatch(piece -> piece != null && piece.side != line.solver());
    }

    private static Optional<Found> found(int moves, Piece first, Piece second) {
        return Optional.of(new Found(moves, SolutionLine.letter(first) + "-" + SolutionLine.letter(second)));
    }

    private static Set<Square> attacked(ChessGame game, Square from) {
        return SolutionMoves.Attacks.attackedBy(game, from);
    }

    /** Lichess's number for a kind of piece, from 1 for a pawn to 6 for the king. */
    private static int rank(PieceType type) {
        return "pnbrqk".indexOf(SolutionMoves.letter(type)) + 1;
    }

    private static boolean onLine(Square from, Square square, Square to) {
        return SolutionLine.aligned(from, to) && SolutionMoves.between(from, square, to);
    }

    /** Whether three squares share a rank, a file, or a diagonal. */
    private static boolean sameLine(Square first, Square second, Square third) {
        return (first.x == second.x && second.x == third.x) || (first.y == second.y && second.y == third.y)
                || (first.x - first.y == second.x - second.y && second.x - second.y == third.x - third.y)
                || (first.x + first.y == second.x + second.y && second.x + second.y == third.x + third.y);
    }
}
