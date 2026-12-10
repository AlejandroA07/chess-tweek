package com.chesstweek.training.internal.guide;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.ThinkingGuideLines;
import com.chesstweek.training.internal.persistence.ThinkingGuideLineStore;

/**
 * Keeps the Thinking Guide's finished lines. Every move is played from the starting position, and
 * the card's own moves must end by its rule: Opening Readiness on the owner's castling move within
 * {@value ThinkingGuideLines#OPENING_READINESS_MOVES} owner moves, Active Middlegame Play after
 * {@value ThinkingGuideLines#ACTIVE_MIDDLEGAME_MOVES} owner moves, and Calculation, Attack and
 * Defense, and Plans after {@value ThinkingGuideLines#CALCULATION_AND_PLANS_MOVES}. A line that
 * ends the game cannot be continued, so it is not kept.
 */
@Service
public class ThinkingGuideLineService implements ThinkingGuideLines {

    private static final ExplorerPosition START = ExplorerPosition
            .parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")
            .orElseThrow();

    private final ThinkingGuideLineStore store;
    private final Clock clock;

    @Autowired
    public ThinkingGuideLineService(ThinkingGuideLineStore store) {
        this(store, Clock.systemUTC());
    }

    ThinkingGuideLineService(ThinkingGuideLineStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    @Override
    public KeepResult keep(String accountId, Card card, Side side, Long fromId, List<String> moves) {
        Objects.requireNonNull(card);
        if (moves == null || moves.isEmpty()) {
            return new NotEnded();
        }
        List<String> before;
        Side owner;
        Optional<Card> previous = card.previous();
        if (previous.isEmpty()) {
            if (side == null) {
                return new NotEnded();
            }
            before = List.of();
            owner = side;
        } else {
            Optional<KeptLine> from = fromId == null ? Optional.empty()
                    : store.find(accountId, fromId).flatMap(ThinkingGuideLineService::read)
                            .filter(line -> line.card() == previous.get());
            if (from.isEmpty()) {
                return new FromNotFound();
            }
            before = from.get().moves().stream().map(Move::uci).toList();
            owner = from.get().side();
        }
        List<String> all = new ArrayList<>(before);
        all.addAll(moves);
        Optional<ExplorerLine> line = ExplorerLine.play(START, all);
        if (line.isEmpty() || !ended(card, owner, line.get(), before.size())) {
            return new NotEnded();
        }
        String text = String.join(" ", line.get().steps().stream().map(ExplorerLine.Step::uci).toList());
        if (store.count(accountId, card.key()) >= MAX_LINES_PER_CARD
                && store.all(accountId, card.key()).stream().noneMatch(stored -> stored.moves().equals(text))) {
            return new TooMany();
        }
        long id = store.put(accountId, card.key(), sideName(owner), text, before.size(), clock.instant());
        return store.find(accountId, id).flatMap(ThinkingGuideLineService::read)
                .<KeepResult>map(Kept::new)
                .orElseThrow(() -> new IllegalStateException("The kept line could not be read"));
    }

    @Override
    public List<KeptLine> lines(String accountId, Card card) {
        Objects.requireNonNull(card);
        return store.all(accountId, card.key()).stream()
                .map(ThinkingGuideLineService::read)
                .flatMap(Optional::stream)
                .toList();
    }

    @Override
    public Map<Card, Integer> counts(String accountId) {
        Map<String, Integer> stored = store.counts(accountId);
        Map<Card, Integer> counts = new EnumMap<>(Card.class);
        for (Card card : Card.values()) {
            counts.put(card, stored.getOrDefault(card.key(), 0));
        }
        return counts;
    }

    @Override
    public boolean remove(String accountId, long id) {
        return store.delete(accountId, id);
    }

    /**
     * Whether the card's moves, from ply {@code cardStart} of {@code line}, end by the card's rule:
     * the last move is the owner's, the game goes on after it, and the owner's moves meet the card's
     * count (or, in Opening Readiness, the last one castles and no earlier one did).
     */
    static boolean ended(Card card, Side owner, ExplorerLine line, int cardStart) {
        List<ExplorerLine.Step> steps = line.steps();
        if (steps.size() <= cardStart || !isOwners(owner, steps.size() - 1) || !line.end().hasLegalMove()) {
            return false;
        }
        List<String> ownerMoves = new ArrayList<>();
        for (int ply = cardStart; ply < steps.size(); ply++) {
            if (isOwners(owner, ply)) {
                ownerMoves.add(steps.get(ply).san());
            }
        }
        return switch (card) {
            case OPENING_READINESS -> ownerMoves.size() <= OPENING_READINESS_MOVES
                    && castles(ownerMoves.getLast())
                    && ownerMoves.subList(0, ownerMoves.size() - 1).stream().noneMatch(ThinkingGuideLineService::castles);
            case ACTIVE_MIDDLEGAME -> ownerMoves.size() == ACTIVE_MIDDLEGAME_MOVES;
            case CALCULATION_AND_PLANS -> ownerMoves.size() == CALCULATION_AND_PLANS_MOVES;
        };
    }

    /** Whether ply {@code ply} from the starting position (0 is White's first move) is the owner's. */
    private static boolean isOwners(Side owner, int ply) {
        return (ply % 2 == 0) == (owner == Side.WHITE);
    }

    private static boolean castles(String san) {
        return san.matches("O-O(-O)?[+#]?");
    }

    /** A stored line read back, played again so its moves carry SAN; empty when it no longer reads. */
    private static Optional<KeptLine> read(ThinkingGuideLineStore.StoredLine stored) {
        Optional<Card> card = Card.fromKey(stored.card());
        Optional<Side> side = Arrays.stream(Side.values())
                .filter(value -> sideName(value).equals(stored.side()))
                .findFirst();
        Optional<ExplorerLine> line = ExplorerLine.play(START, List.of(stored.moves().split(" ")));
        if (card.isEmpty() || side.isEmpty() || line.isEmpty() || stored.cardStartPly() >= line.get().steps().size()) {
            return Optional.empty();
        }
        return Optional.of(new KeptLine(
                stored.id(),
                card.get(),
                side.get(),
                line.get().steps().stream().map(step -> new Move(step.uci(), step.san(), step.position())).toList(),
                stored.cardStartPly(),
                line.get().end(),
                stored.keptAt()));
    }

    private static String sideName(Side side) {
        return side.name().toLowerCase(Locale.ROOT);
    }
}
