package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.OpeningCards.Card;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.application.OpeningsPuzzleStore.Line;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.shared.chess.OpeningTagLines;

/**
 * Openings Puzzles over the shared Puzzle training, for the openings on the owner's cards. Each
 * starting line is found in the bundled opening table. A Puzzle is started as an ordinary category
 * attempt of {@link PuzzleTrainingService} and linked to its package; it is done once a linked attempt
 * is completed.
 */
@Service
public class OpeningsPuzzleService implements OpeningsPuzzles {

    private final OpeningsPuzzleStore store;
    private final OpeningCards cards;
    private final PuzzleTrainingService training;
    private final OpeningsPuzzleIndexRefresh refresh;

    OpeningsPuzzleService(OpeningsPuzzleStore store, OpeningCards cards, PuzzleTrainingService training,
            OpeningsPuzzleIndexRefresh refresh) {
        this.store = store;
        this.cards = cards;
        this.training = training;
        this.refresh = refresh;
    }

    @Override
    public Overview overview(String accountId) {
        requireAccount(accountId);
        List<Card> openings = cards.cards(accountId);
        Set<Line> lines = new HashSet<>();
        for (Card card : openings) {
            entries(card).forEach(entry -> lines.add(entry.line()));
        }
        Snapshot snapshot = snapshot(accountId, lines);
        PuzzleLibraryFilter.Range ratings = store.ratings();
        return new Overview(ratings.low(), ratings.high(), openings.stream()
                .map(card -> new OpeningEntry(opening(card), entries(card).stream().map(snapshot::variation).toList()))
                .toList());
    }

    @Override
    public boolean preparing() {
        return refresh.preparing();
    }

    @Override
    public Optional<VariationDetail> variation(String accountId, String opening, String key) {
        requireAccount(accountId);
        return find(accountId, opening, key).map(entry -> new VariationDetail(
                opening(entry.card()), store.ratings(), snapshot(accountId, Set.of(entry.line())).variation(entry),
                startingLine(entry)));
    }

    @Override
    public Next next(String accountId, String opening, String key, Phase phase) {
        requireAccount(accountId);
        Optional<Entry> found = phase == null ? Optional.empty() : find(accountId, opening, key);
        if (found.isEmpty()) {
            return new Next(NextOutcome.NOT_FOUND, null, 0, null);
        }
        Line line = found.get().line();
        // Starting a Puzzle does not change what is done, so the snapshot's package stays exact.
        PackageEntry entry = snapshot(accountId, Set.of(line)).variation(found.get()).packages().get(phase.ordinal());
        OpeningsPuzzleStore.Member after = null;
        while (true) {
            Optional<OpeningsPuzzleStore.Member> member = store.firstUndone(accountId, line, phase, after);
            if (member.isEmpty()) {
                return new Next(NextOutcome.COMPLETE, null, 0, entry);
            }
            // A Puzzle removed between the seek and the start is passed over.
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, member.get().puzzleId());
            if (attempt.isPresent()) {
                store.started(accountId, key, phase, member.get().puzzleId(), attempt.get().attemptId());
                return new Next(NextOutcome.STARTED, attempt.get(), store.position(line, phase, member.get()), entry);
            }
            after = member.get();
        }
    }

    @Override
    public boolean restart(String accountId, String opening, String key, Phase phase) {
        requireAccount(accountId);
        Optional<Entry> found = phase == null ? Optional.empty() : find(accountId, opening, key);
        found.ifPresent(entry -> store.restart(accountId, entry.line(), phase));
        return found.isPresent();
    }

    /** The whole opening of a card, or one of the card's variations. */
    private record Entry(Card card, String key, String name) {

        Line line() {
            return new Line(key, card.playedSide());
        }
    }

    /** The whole opening first, then the card's variations in the owner's order. */
    private static List<Entry> entries(Card card) {
        List<Entry> entries = new ArrayList<>();
        entries.add(new Entry(card, card.key(), card.name()));
        for (OpeningCards.Variation variation : card.variations()) {
            if (!variation.key().equals(card.key())) {
                entries.add(new Entry(card, variation.key(), variation.name()));
            }
        }
        return entries;
    }

    private Optional<Entry> find(String accountId, String opening, String key) {
        return cards.cards(accountId).stream().filter(card -> card.key().equals(opening))
                .flatMap(card -> entries(card).stream()).filter(entry -> entry.key().equals(key)).findFirst();
    }

    private static Opening opening(Card card) {
        return new Opening(card.key(), card.name(), card.playedSide());
    }

    /** The variation's line, else its opening's: Lichess's "Other variations" have none of their own. */
    private static List<String> startingLine(Entry entry) {
        OpeningTagLines lines = OpeningTagLines.bundled();
        return lines.line(entry.key()).or(() -> lines.line(entry.card().key()))
                .map(OpeningTable.Line::moves).orElse(List.of());
    }

    private Snapshot snapshot(String accountId, Set<Line> lines) {
        return new Snapshot(store.sizes(lines), store.done(accountId));
    }

    /** The index sizes and the account's progress, read once per request. */
    private record Snapshot(
            Map<Line, Map<Phase, Integer>> sizes, Map<Line, Map<Phase, OpeningsPuzzleStore.Done>> done) {

        Variation variation(Entry entry) {
            Map<Phase, Integer> size = sizes.getOrDefault(entry.line(), Map.of());
            Map<Phase, OpeningsPuzzleStore.Done> progress = done.getOrDefault(entry.line(), Map.of());
            List<PackageEntry> packages = new ArrayList<>();
            for (Phase phase : Phase.values()) {
                OpeningsPuzzleStore.Done counted = progress.get(phase);
                packages.add(new PackageEntry(phase, size.getOrDefault(phase, 0),
                        counted == null ? 0 : counted.done(), counted == null ? 0 : counted.solvedClean()));
            }
            return new Variation(entry.key(), entry.name(), packages);
        }
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || accountId.isBlank()) {
            throw new IllegalArgumentException("An account is required");
        }
    }
}
