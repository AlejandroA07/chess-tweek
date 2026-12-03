package com.chesstweek.training.internal.loop;

import java.time.Clock;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.random.RandomGenerator;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.training.PuzzleLibrary;
import com.chesstweek.training.PuzzleLoop;
import com.chesstweek.training.PuzzleLoopPositions;
import com.chesstweek.training.ThinkingPractice;
import com.chesstweek.training.ThinkingPractice.Answer;
import com.chesstweek.training.ThinkingPractice.AssessmentOutcome;
import com.chesstweek.training.ThinkingPractice.ExerciseKind;
import com.chesstweek.training.ThinkingPractice.HelpLevel;
import com.chesstweek.training.ThinkingPractice.MoveResult;
import com.chesstweek.training.ThinkingPractice.Response;
import com.chesstweek.training.ThinkingPractice.SelfAssessment;
import com.chesstweek.training.ThinkingPractice.Step;
import com.chesstweek.training.internal.persistence.JdbcPuzzleLibraryStore;
import com.chesstweek.training.internal.persistence.JdbcPuzzleLoopStore;
import com.chesstweek.training.internal.persistence.JdbcPuzzleLoopStore.ExerciseRow;
import com.chesstweek.training.internal.persistence.JdbcPuzzleLoopStore.GamePositionRow;

@Service
public class PuzzleLoopService implements PuzzleLoop {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    /** Library draws per pick before the library counts as empty for this pick. */
    private static final int LIBRARY_DRAWS = 6;
    /** Own Puzzle lines are their first three engine moves, as in Own Puzzle solving. */
    private static final int OWN_PUZZLE_DECISION_MOVES = 3;

    private final JdbcPuzzleLoopStore store;
    private final JdbcPuzzleLibraryStore library;
    private final RandomGenerator random;
    private final Clock clock;

    @Autowired
    public PuzzleLoopService(JdbcPuzzleLoopStore store, JdbcPuzzleLibraryStore library) {
        this(store, library, RandomGenerator.getDefault(), Clock.systemUTC());
    }

    PuzzleLoopService(
            JdbcPuzzleLoopStore store, JdbcPuzzleLibraryStore library, RandomGenerator random, Clock clock) {
        this.store = store;
        this.library = library;
        this.random = random;
        this.clock = clock;
    }

    @Override
    public Overview overview(String accountId) {
        requireAccount(accountId);
        return new Overview(
                store.countGamePositions(accountId, PuzzleLoopPositions.Kind.OWN_PUZZLE),
                store.countGamePositions(accountId, PuzzleLoopPositions.Kind.ORDINARY),
                library.hasCurrentPuzzle(),
                store.counts(accountId),
                store.openExercise(accountId).map(ExerciseRow::id).orElse(null));
    }

    @Override
    @Transactional
    public NextResult next(String accountId, RatingRange range) {
        requireAccount(accountId);
        if (range == null) {
            throw new IllegalArgumentException("Rating range is required");
        }
        JdbcPuzzleLoopStore.Item last = store.lastItem(accountId).orElse(null);
        JdbcPuzzleLoopStore.Item repeat = null;
        List<Source> sources = new ArrayList<>(List.of(Source.values()));
        // Each source is equally likely; an empty one passes the pick to the others. A source whose
        // only offer is the position just served passes too, so it comes back at once only when
        // nothing else is available.
        while (!sources.isEmpty()) {
            Source source = sources.remove(random.nextInt(sources.size()));
            Long itemId = pick(accountId, source, range).orElse(null);
            if (itemId == null) {
                continue;
            }
            JdbcPuzzleLoopStore.Item item = new JdbcPuzzleLoopStore.Item(source, itemId);
            if (item.equals(last)) {
                repeat = item;
                continue;
            }
            return start(accountId, source, itemId, range, false);
        }
        return repeat == null
                ? new NextResult(NextOutcome.NO_POSITION, null)
                : start(accountId, repeat.source(), repeat.itemId(), range, false);
    }

    @Override
    public Optional<Exercise> current(String accountId) {
        requireAccount(accountId);
        ExerciseRow row = store.openExercise(accountId).orElse(null);
        if (row == null) {
            return Optional.empty();
        }
        return line(accountId, row.source(), row.itemId())
                .filter(line -> row.nextDecision() < line.decisions())
                .map(line -> exercise(row, line, row.nextDecision()));
    }

    @Override
    @Transactional
    public CommitResult commit(
            String accountId, long exerciseId, int decisionIndex, HelpLevel helpLevel, Response response) {
        requireAccount(accountId);
        ExerciseRow row = store.exercise(accountId, exerciseId).orElse(null);
        if (row == null) {
            return new CommitResult(CommitOutcome.NOT_FOUND, null);
        }
        if (row.state() != JdbcPuzzleLoopStore.ExerciseState.OPEN || row.nextDecision() != decisionIndex) {
            return new CommitResult(CommitOutcome.FINISHED, null);
        }
        LoopLine line = line(accountId, row.source(), row.itemId()).orElse(null);
        if (line == null || decisionIndex >= line.decisions()) {
            return new CommitResult(CommitOutcome.FINISHED, null);
        }
        if (helpLevel == null || !validResponse(response)) {
            return new CommitResult(CommitOutcome.INVALID, null);
        }
        LoopLine.Decision decision = line.decision(decisionIndex);
        String move = null;
        String moveSan = null;
        if (!response.moveNotSure()) {
            ExplorerLine.Step played = ExplorerLine.play(decision.position(), List.of(response.move()))
                    .map(line1 -> line1.steps().getFirst())
                    .orElse(null);
            if (played == null) {
                return new CommitResult(CommitOutcome.ILLEGAL_MOVE, null);
            }
            move = played.uci();
            moveSan = played.san();
        }
        List<String> accepted = line.accepted(decisionIndex);
        MoveResult moveResult = move == null
                ? MoveResult.NOT_SURE
                : accepted.contains(move) || LoopLine.mates(decision.position(), move)
                        ? MoveResult.CHECKED_ANSWER
                        : MoveResult.NOT_CHECKED;
        boolean last = decisionIndex == line.decisions() - 1;
        Map<Step, Answer> answers = new EnumMap<>(Step.class);
        response.answers().forEach((step, answer) -> answers.put(step, new Answer(
                answer.text() == null ? "" : answer.text().strip(), answer.notSure())));
        boolean committed = store.commitDecision(
                accountId,
                exerciseId,
                decisionIndex,
                new JdbcPuzzleLoopStore.Decision(helpLevel, move, moveResult, answers),
                last,
                now());
        if (!committed) {
            return new CommitResult(CommitOutcome.FINISHED, null);
        }
        List<String> reference = line.reference(decisionIndex);
        return new CommitResult(CommitOutcome.COMMITTED, new Feedback(
                exerciseId,
                decisionIndex,
                move,
                moveSan,
                moveResult,
                row.kind(),
                accepted,
                accepted.stream().map(uci -> LoopLine.san(decision.position(), List.of(uci)).getFirst()).toList(),
                reference,
                LoopLine.san(decision.position(), reference),
                last ? null : exercise(row, line, decisionIndex + 1),
                last ? reveal(accountId, row.source(), row.itemId()) : null));
    }

    @Override
    @Transactional
    public NextResult tryAgain(String accountId, long exerciseId) {
        requireAccount(accountId);
        ExerciseRow row = store.exercise(accountId, exerciseId).orElse(null);
        if (row == null || line(accountId, row.source(), row.itemId()).isEmpty()) {
            return new NextResult(NextOutcome.NOT_FOUND, null);
        }
        return start(accountId, row.source(), row.itemId(), row.range(), true);
    }

    @Override
    @Transactional
    public AssessmentOutcome assess(
            String accountId, long exerciseId, int decisionIndex, Map<Step, SelfAssessment> assessments) {
        requireAccount(accountId);
        if (store.exercise(accountId, exerciseId).isEmpty()) {
            return AssessmentOutcome.NOT_FOUND;
        }
        if (!store.decisionCommitted(accountId, exerciseId, decisionIndex)) {
            return AssessmentOutcome.NOT_COMMITTED;
        }
        if (assessments == null || assessments.isEmpty()
                || assessments.entrySet().stream().anyMatch(
                        entry -> entry.getKey() == null || entry.getValue() == null)) {
            return AssessmentOutcome.INVALID;
        }
        store.assess(accountId, exerciseId, decisionIndex, assessments);
        return AssessmentOutcome.SAVED;
    }

    private NextResult start(String accountId, Source source, long itemId, RatingRange range, boolean tryAgain) {
        LoopLine line = line(accountId, source, itemId).orElseThrow();
        // A position whose reference this account has seen can never be an independent result again.
        ExerciseKind kind = tryAgain || store.hasCommittedDecision(accountId, source, itemId)
                ? ExerciseKind.ASSISTED
                : ExerciseKind.INDEPENDENT;
        long id = store.startExercise(accountId, source, itemId, range, kind, tryAgain, now());
        ExerciseRow row = new ExerciseRow(
                id, source, itemId, range, kind, tryAgain, JdbcPuzzleLoopStore.ExerciseState.OPEN, 0);
        return new NextResult(NextOutcome.STARTED, exercise(row, line, 0));
    }

    private Optional<Long> pick(String accountId, Source source, RatingRange range) {
        return switch (source) {
            case OWN_PUZZLE -> store.pickGamePosition(accountId, PuzzleLoopPositions.Kind.OWN_PUZZLE);
            case ORDINARY -> store.pickGamePosition(accountId, PuzzleLoopPositions.Kind.ORDINARY);
            case LIBRARY -> pickLibrary(accountId, range);
        };
    }

    private Optional<Long> pickLibrary(String accountId, RatingRange range) {
        for (int draw = 0; draw < LIBRARY_DRAWS; draw++) {
            Long puzzleId = library.randomPuzzleIdInRatings(range.min(), range.max(), random).orElse(null);
            if (puzzleId == null) {
                return Optional.empty();
            }
            if (!store.libraryRecentlyServed(accountId, puzzleId)
                    && line(accountId, Source.LIBRARY, puzzleId).isPresent()) {
                return Optional.of(puzzleId);
            }
        }
        return Optional.empty();
    }

    /** The exercise's moves, or empty when its position is gone or does not replay. */
    private Optional<LoopLine> line(String accountId, Source source, long itemId) {
        if (source == Source.LIBRARY) {
            return library.puzzle(itemId).flatMap(PuzzleLoopService::libraryLine);
        }
        return store.gamePosition(accountId, itemId)
                .filter(position -> position.kind().source() == source)
                .flatMap(PuzzleLoopService::gameLine);
    }

    private static Optional<LoopLine> libraryLine(PuzzleLibrary.Puzzle puzzle) {
        List<String> solution = puzzle.solutionMoves();
        return LoopLine.of(puzzle.sourceFen(), puzzle.setupMove(), puzzle.positionFen(),
                solution, solution, solution.isEmpty() ? List.of() : List.of(solution.getFirst()));
    }

    private static Optional<LoopLine> gameLine(GamePositionRow position) {
        List<String> reference = position.referenceLine();
        List<String> decisions = position.kind() == PuzzleLoopPositions.Kind.OWN_PUZZLE
                && reference.size() >= OWN_PUZZLE_DECISION_MOVES
                ? reference.subList(0, OWN_PUZZLE_DECISION_MOVES)
                : reference.subList(0, 1);
        return LoopLine.of(position.previousFen(), position.previousMove(), position.positionFen(),
                decisions, reference, position.acceptedMoves());
    }

    private static Exercise exercise(ExerciseRow row, LoopLine line, int index) {
        LoopLine.Decision decision = line.decision(index);
        return new Exercise(
                row.id(),
                index,
                decision.previous().fen(),
                decision.lastMove(),
                decision.lastMoveSan(),
                decision.position().fen(),
                decision.orientation(),
                row.kind(),
                row.tryAgain(),
                row.range());
    }

    private SourceReveal reveal(String accountId, Source source, long itemId) {
        if (source == Source.LIBRARY) {
            PuzzleLibrary.Puzzle puzzle = library.puzzle(itemId).orElseThrow();
            return new SourceReveal(source, null, null, null, null, null, null,
                    puzzle.externalId(), puzzle.rating(), puzzle.themes(), puzzle.gameUrl());
        }
        GamePositionRow position = store.gamePosition(accountId, itemId).orElseThrow();
        return new SourceReveal(source, position.gameSource(), position.gameId(), position.sourcePly(),
                position.label(), position.phase(), position.openingName(), null, null, List.of(), null);
    }

    /** All four steps, each text or Not sure, and the move exactly when it is not Not sure. */
    private static boolean validResponse(Response response) {
        if (response == null || response.answers() == null
                || !response.answers().keySet().equals(Set.of(Step.values()))) {
            return false;
        }
        for (Answer answer : response.answers().values()) {
            if (answer == null) {
                return false;
            }
            String text = answer.text() == null ? "" : answer.text().strip();
            if (text.length() > ThinkingPractice.MAX_ANSWER_LENGTH || (!answer.notSure() && text.isEmpty())) {
                return false;
            }
        }
        return response.moveNotSure() == (response.move() == null);
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Account ID is invalid");
        }
    }

    private long now() {
        return clock.instant().toEpochMilli();
    }
}
