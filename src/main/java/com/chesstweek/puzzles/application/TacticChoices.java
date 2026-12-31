package com.chesstweek.puzzles.application;

import java.util.Map;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

/**
 * The two choices of each tactic, read from a Puzzle's stored pattern ({@code docs/specs/tactical-recognition.md},
 * "The choices"). The pattern is a fingerprint without the moves before it: pieces as letters, joined by
 * {@code -}, as {@link ForkFingerprints} and the other fingerprint rules write it.
 */
public final class TacticChoices {

    private static final Map<Character, String> PIECES = Map.of(
            'p', "pawn", 'n', "knight", 'b', "bishop", 'r', "rook", 'q', "queen", 'k', "king");

    /** A pattern's place in its tactic; {@code second} is null for a tactic with one choice. */
    public record Choices(String first, @Nullable String second) {}

    private TacticChoices() {}

    /** The choices a fingerprint of {@code tactic} belongs to, or empty for one that this tactic cannot have. */
    public static Optional<Choices> of(String tactic, String fingerprint) {
        String[] parts = fingerprint.substring(fingerprint.indexOf('_') + 1).split("-");
        return switch (tactic) {
            case "fork", "doubleCheck", "xRayAttack", "collinearMove", "attackingF2F7" -> choices(piece(parts, 0));
            case "pin" -> choices(piece(parts, 0), word(parts, 2, Map.of("w", "takes", "h", "holds")));
            // The piece in front of the skewer.
            case "skewer" -> choices(piece(parts, 0), piece(parts, 1).map(front -> front.equals("king") ? "king" : "piece"));
            case "discoveredAttack" -> choices(piece(parts, 0),
                    word(parts, 3, Map.of("a", "attack", "c", "check", "d", "check")));
            case "sacrifice", "quietMove" -> choices(piece(parts, 0), word(parts, 1, Map.of("mate", "mate", "other", "other")));
            case "defensiveMove" -> choices(piece(parts, 0), word(parts, 1, Map.of("check", "check", "quiet", "quiet")));
            case "attraction" -> choices(piece(parts, 0), piece(parts, 1));
            // What the owner spots first comes first: the defender, the loose piece, the line.
            case "deflection", "capturingDefender", "clearance", "hangingPiece", "trappedPiece" ->
                    choices(piece(parts, 1), piece(parts, 0));
            // A move that neither checks nor takes is written as the piece alone.
            case "intermezzo" -> choices(piece(parts, 0), Optional.of(parts[0].endsWith("c") ? "check"
                    : parts[0].endsWith("x") ? "takes" : "quiet"));
            case "interference" -> {
                int blocker = parts[0].equals("own") ? 1 : 0;
                yield choices(piece(parts, blocker + 1), piece(parts, blocker));
            }
            default -> Optional.empty();
        };
    }

    private static Optional<Choices> choices(Optional<String> first) {
        return first.map(value -> new Choices(value, null));
    }

    private static Optional<Choices> choices(Optional<String> first, Optional<String> second) {
        return first.flatMap(one -> second.map(two -> new Choices(one, two)));
    }

    private static Optional<String> piece(String[] parts, int index) {
        return index < parts.length && !parts[index].isEmpty()
                ? Optional.ofNullable(PIECES.get(parts[index].charAt(0))) : Optional.empty();
    }

    private static Optional<String> word(String[] parts, int index, Map<String, String> words) {
        return index < parts.length ? Optional.ofNullable(words.get(parts[index])) : Optional.empty();
    }
}
