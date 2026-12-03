package com.chesstweek.training.internal.loop;

import java.time.Clock;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.PuzzleLoopPositions;
import com.chesstweek.training.internal.persistence.JdbcPuzzleLoopStore;

@Service
public class PuzzleLoopPositionService implements PuzzleLoopPositions {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final Pattern GAME_ID = Pattern.compile("[A-Za-z0-9]{1,32}");
    private static final Set<String> GAME_SOURCES = Set.of("lichess", "chesscom");
    private static final Set<String> ERROR_LABELS = Set.of("inaccuracy", "mistake", "blunder");
    private static final Set<String> PHASES = Set.of("opening", "middlegame", "endgame");
    private static final int MAX_POSITIONS = 2_000;
    private static final int MAX_OPENING_NAME = 160;

    private final JdbcPuzzleLoopStore store;
    private final Clock clock;

    @Autowired
    public PuzzleLoopPositionService(JdbcPuzzleLoopStore store) {
        this(store, Clock.systemUTC());
    }

    PuzzleLoopPositionService(JdbcPuzzleLoopStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    @Override
    @Transactional
    public int collect(String accountId, List<NewGamePosition> positions) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Account ID is invalid");
        }
        if (positions == null || positions.size() > MAX_POSITIONS) {
            throw new IllegalArgumentException("Position list is invalid");
        }
        long now = clock.instant().toEpochMilli();
        int stored = 0;
        for (NewGamePosition position : positions) {
            NewGamePosition valid = valid(position);
            if (valid != null && store.insertGamePosition(accountId, valid, now)) {
                stored++;
            }
        }
        return stored;
    }

    @Override
    public int rulesVersion() {
        return store.rulesVersion();
    }

    @Override
    @Transactional
    public void recordRulesVersion(int version) {
        if (version < 1 || version > 1000) {
            throw new IllegalArgumentException("Rules version is invalid");
        }
        store.recordRulesVersion(version);
    }

    /**
     * The position with an unusable opening name dropped, or null when any other field is invalid
     * or its moves do not replay.
     */
    private static NewGamePosition valid(NewGamePosition position) {
        if (position == null || position.kind() == null
                || !GAME_SOURCES.contains(position.gameSource())
                || position.gameId() == null || !GAME_ID.matcher(position.gameId()).matches()
                || position.sourcePly() < 2 || position.sourcePly() > 1200
                || position.analysisVersionId() < 1
                || !PHASES.contains(position.phase())
                || position.gamePlayedAt() == null || position.gamePlayedAt().toEpochMilli() < 0
                || position.acceptedMoves().isEmpty()
                || position.acceptedMoves().size() > MAX_LINE_MOVES
                || position.referenceLine().isEmpty()
                || position.referenceLine().size() > MAX_LINE_MOVES
                || !position.acceptedMoves().contains(position.referenceLine().getFirst())) {
            return null;
        }
        boolean labelFits = position.kind() == Kind.ORDINARY
                ? "none".equals(position.label())
                : ERROR_LABELS.contains(position.label());
        if (!labelFits || position.previousMoveUci() == null
                || LoopLine.of(position.previousFen(), position.previousMoveUci(), position.positionFen(),
                        position.referenceLine().subList(0, 1), position.referenceLine(),
                        position.acceptedMoves()).isEmpty()) {
            return null;
        }
        String opening = position.openingName();
        boolean openingFits = opening != null && !opening.isBlank() && opening.length() <= MAX_OPENING_NAME;
        return new NewGamePosition(
                position.gameSource(), position.gameId(), position.sourcePly(), position.analysisVersionId(),
                position.kind(), position.label(), position.phase(), openingFits ? opening : null,
                position.previousFen(), position.previousMoveUci(), position.positionFen(),
                position.acceptedMoves(), position.referenceLine(), position.gamePlayedAt());
    }
}
