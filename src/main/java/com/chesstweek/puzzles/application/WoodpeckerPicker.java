package com.chesstweek.puzzles.application;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import com.chesstweek.puzzles.api.Woodpecker;

/**
 * Picks a balanced set (docs/specs/woodpecker-method.md, "The balance"): the same number of Puzzles
 * for every tactic, a smaller share for every named mate, and other mates in one to four. A Puzzle
 * counts for the theme it was picked for, whatever others it has.
 */
public final class WoodpeckerPicker {

    /** The Motifs and the Advanced themes of the Themes page. */
    static final List<String> TACTICS = List.of(
            "advancedPawn", "attackingF2F7", "capturingDefender", "discoveredAttack", "doubleCheck", "exposedKing",
            "fork", "hangingPiece", "kingsideAttack", "pin", "queensideAttack", "sacrifice", "skewer", "trappedPiece",
            "attraction", "clearance", "collinearMove", "discoveredCheck", "defensiveMove", "deflection",
            "interference", "intermezzo", "quietMove", "xRayAttack", "zugzwang");
    static final List<String> NAMED_MATES = List.of(
            "anastasiaMate", "arabianMate", "backRankMate", "balestraMate", "blindSwineMate", "bodenMate",
            "cornerMate", "doubleBishopMate", "dovetailMate", "epauletteMate", "hookMate", "killBoxMate",
            "pillsburysMate", "morphysMate", "operaMate", "swallowstailMate", "triangleMate", "vukovicMate",
            "smotheredMate");
    /** What a mate without a named pattern is picked for. */
    static final String OTHER_MATE = "mate";
    private static final Set<String> MATE_LENGTHS = Set.of("mateIn1", "mateIn2", "mateIn3", "mateIn4");

    static final int PER_TACTIC = 14;
    static final int PER_NAMED_MATE = 5;
    static final int OTHER_MATES = 55;

    private WoodpeckerPicker() {}

    public record Candidate(long puzzleId, List<String> themes) {}

    public record Picked(long puzzleId, String pickedFor) {}

    /** At most {@link Woodpecker#SET_SIZE} Puzzles in a random order. */
    static List<Picked> balanced(List<Candidate> candidates, Random random) {
        Map<String, Integer> shares = new LinkedHashMap<>();
        TACTICS.forEach(theme -> shares.put(theme, PER_TACTIC));
        NAMED_MATES.forEach(theme -> shares.put(theme, PER_NAMED_MATE));
        shares.put(OTHER_MATE, OTHER_MATES);

        List<Candidate> shuffled = new ArrayList<>(candidates);
        Collections.shuffle(shuffled, random);
        Map<String, Deque<Long>> pools = new LinkedHashMap<>();
        shares.keySet().forEach(theme -> pools.put(theme, new ArrayDeque<>()));
        for (Candidate candidate : shuffled) {
            for (String theme : groups(candidate.themes())) {
                pools.get(theme).add(candidate.puzzleId());
            }
        }
        // The rarest themes choose first, so that the common ones do not use up their Puzzles.
        List<String> themes = new ArrayList<>(shares.keySet());
        themes.sort(Comparator.comparingInt(theme -> pools.get(theme).size()));
        Set<Long> taken = new HashSet<>();
        List<Picked> picked = new ArrayList<>();
        for (String theme : themes) {
            int left = shares.get(theme);
            while (left > 0 && take(theme, pools.get(theme), taken, picked)) {
                left--;
            }
        }
        // When a theme ran short, the others fill its places in turn.
        boolean found = true;
        while (found && picked.size() < Woodpecker.SET_SIZE) {
            found = false;
            for (String theme : themes) {
                if (picked.size() < Woodpecker.SET_SIZE && take(theme, pools.get(theme), taken, picked)) {
                    found = true;
                }
            }
        }
        Collections.shuffle(picked, random);
        return List.copyOf(picked);
    }

    /** The themes a Puzzle can be picked for. */
    private static Set<String> groups(List<String> themes) {
        Set<String> groups = new HashSet<>();
        boolean named = false;
        for (String theme : themes) {
            named |= NAMED_MATES.contains(theme);
            if (TACTICS.contains(theme) || NAMED_MATES.contains(theme)) {
                groups.add(theme);
            }
        }
        if (!named && themes.stream().anyMatch(MATE_LENGTHS::contains)) {
            groups.add(OTHER_MATE);
        }
        return groups;
    }

    private static boolean take(String theme, Deque<Long> pool, Set<Long> taken, List<Picked> picked) {
        while (!pool.isEmpty()) {
            long puzzleId = pool.remove();
            if (taken.add(puzzleId)) {
                picked.add(new Picked(puzzleId, theme));
                return true;
            }
        }
        return false;
    }
}
