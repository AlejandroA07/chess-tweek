package com.chesstweek.training.internal.loop;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.ThinkingPractice.Orientation;

/**
 * The moves of one Puzzle Loop exercise. The opponent's {@code lastMove} leads from
 * {@code previous} to {@code start}, with the player to move. {@code decisionLine} alternates the
 * player's moves and the opponent's replies and ends on a player move, so the player decides at
 * its even indexes. {@code displayLine} is the reference line shown after the first decision; it
 * begins with the decision line's first move and may run past it.
 *
 * <p>At the first decision {@code firstAccepted} are the checked answers; at later ones only the
 * decision line's move. A move that checkmates is always a checked answer, as in Puzzle solving.
 */
record LoopLine(
        ExplorerPosition previous,
        String lastMove,
        ExplorerPosition start,
        List<String> decisionLine,
        List<String> displayLine,
        Set<String> firstAccepted) {

    LoopLine {
        decisionLine = List.copyOf(decisionLine);
        displayLine = List.copyOf(displayLine);
        firstAccepted = Set.copyOf(new LinkedHashSet<>(firstAccepted));
    }

    /**
     * Builds and validates a line; empty when any move does not replay, the last move does not
     * reach {@code startFen}, the decision line does not end on a player move, the display line
     * does not begin with it, or a first accepted move is not legal.
     */
    static Optional<LoopLine> of(
            String previousFen,
            String lastMove,
            String startFen,
            List<String> decisionLine,
            List<String> displayLine,
            List<String> firstAccepted) {
        ExplorerPosition previous = ExplorerPosition.parse(previousFen).orElse(null);
        ExplorerPosition start = ExplorerPosition.parse(startFen).orElse(null);
        if (previous == null || start == null || decisionLine.isEmpty() || decisionLine.size() % 2 == 0
                || displayLine.isEmpty() || !displayLine.getFirst().equals(decisionLine.getFirst())
                || firstAccepted.isEmpty() || !firstAccepted.contains(decisionLine.getFirst())) {
            return Optional.empty();
        }
        ExplorerLine reached = ExplorerLine.play(previous, List.of(lastMove)).orElse(null);
        if (reached == null || !reached.end().key().equals(start.key())
                || ExplorerLine.play(start, decisionLine).isEmpty()
                || ExplorerLine.play(start, displayLine).isEmpty()) {
            return Optional.empty();
        }
        for (String move : firstAccepted) {
            if (ExplorerLine.play(start, List.of(move)).isEmpty()) {
                return Optional.empty();
            }
        }
        return Optional.of(new LoopLine(
                previous, reached.steps().getFirst().uci(), start, decisionLine, displayLine,
                new LinkedHashSet<>(firstAccepted)));
    }

    int decisions() {
        return (decisionLine.size() + 1) / 2;
    }

    /** The position, the opponent's move into it, and the position before that move. */
    Decision decision(int index) {
        if (index < 0 || index >= decisions()) {
            throw new IllegalArgumentException("No such decision");
        }
        if (index == 0) {
            String san = ExplorerLine.play(previous, List.of(lastMove)).orElseThrow()
                    .steps().getFirst().san();
            return new Decision(previous, lastMove, san, start, orientation(start));
        }
        ExplorerLine played = ExplorerLine.play(start, decisionLine.subList(0, 2 * index)).orElseThrow();
        ExplorerLine.Step reply = played.steps().getLast();
        ExplorerPosition before = played.steps().size() < 2
                ? start
                : played.steps().get(played.steps().size() - 2).position();
        return new Decision(before, reply.uci(), reply.san(), reply.position(), orientation(reply.position()));
    }

    /** The checked answers at a decision, decision line move first. */
    List<String> accepted(int index) {
        if (index == 0) {
            List<String> moves = new ArrayList<>();
            moves.add(decisionLine.getFirst());
            firstAccepted.stream().filter(move -> !move.equals(decisionLine.getFirst())).sorted()
                    .forEach(moves::add);
            return moves;
        }
        return List.of(decisionLine.get(2 * index));
    }

    /**
     * The reference line from a decision on. Before the last decision it stops at the opponent's
     * reply, which the next decision shows anyway, so no later decision's answer is revealed
     * before that decision is committed.
     */
    List<String> reference(int index) {
        if (index < decisions() - 1) {
            return decisionLine.subList(2 * index, 2 * index + 2);
        }
        if (index == 0) {
            return displayLine;
        }
        int from = 2 * index;
        boolean displayFollows = displayLine.size() > from
                && displayLine.subList(0, from).equals(decisionLine.subList(0, from));
        return displayFollows
                ? displayLine.subList(from, displayLine.size())
                : decisionLine.subList(from, decisionLine.size());
    }

    /** Whether a legal standard-form move from the decision's position checkmates. */
    static boolean mates(ExplorerPosition position, String move) {
        return ExplorerLine.play(position, List.of(move))
                .map(line -> line.end().inCheck() && !line.end().hasLegalMove())
                .orElse(false);
    }

    /** SAN for each move of a line from {@code position}; the line must replay. */
    static List<String> san(ExplorerPosition position, List<String> line) {
        return ExplorerLine.play(position, line).orElseThrow().steps().stream()
                .map(ExplorerLine.Step::san)
                .toList();
    }

    private static Orientation orientation(ExplorerPosition position) {
        return position.whiteToMove() ? Orientation.WHITE : Orientation.BLACK;
    }

    record Decision(
            ExplorerPosition previous,
            String lastMove,
            String lastMoveSan,
            ExplorerPosition position,
            Orientation orientation) {}
}
