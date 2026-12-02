package com.chesstweek.training.internal.thinking;

import java.time.Clock;
import java.util.EnumMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.ThinkingPractice;
import com.chesstweek.training.internal.persistence.ThinkingPracticeStore;

@Service
public class ThinkingPracticeService implements ThinkingPractice {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final Set<Step> PREDICTION_STEPS = Set.of(Step.CHOOSE);
    private static final Set<Step> ALL_STEPS = Set.of(Step.values());

    private final ThinkingPracticeContent content;
    private final ThinkingPracticeStore store;
    private final Clock clock;

    @Autowired
    public ThinkingPracticeService(ThinkingPracticeContentLoader loader, ThinkingPracticeStore store) {
        this(loader.content(), store, Clock.systemUTC());
    }

    ThinkingPracticeService(ThinkingPracticeContent content, ThinkingPracticeStore store, Clock clock) {
        this.content = content;
        this.store = store;
        this.clock = clock;
    }

    @Override
    public Catalog catalog() {
        return content.catalog();
    }

    @Override
    public Progress progress(String accountId) {
        requireAccount(accountId);
        return new Progress(version(), store.progress(accountId, version()));
    }

    @Override
    @Transactional
    public ExampleOutcome viewExample(String accountId, String positionKey) {
        requireAccount(accountId);
        Position position = content.position(positionKey).orElse(null);
        if (position == null) {
            return ExampleOutcome.NOT_FOUND;
        }
        if (position.stage() != Stage.WORKED_EXAMPLE) {
            return ExampleOutcome.NOT_AN_EXAMPLE;
        }
        store.recordExampleView(accountId, version(), positionKey, now());
        return ExampleOutcome.RECORDED;
    }

    @Override
    @Transactional
    public StartResult start(String accountId, String positionKey, HelpLevel helpLevel) {
        requireAccount(accountId);
        if (helpLevel == null) {
            throw new IllegalArgumentException("Help level is required");
        }
        Position position = content.position(positionKey).orElse(null);
        if (position == null) {
            return new StartResult(StartOutcome.NOT_FOUND, 0);
        }
        if (position.stage() == Stage.WORKED_EXAMPLE) {
            return new StartResult(StartOutcome.WORKED_EXAMPLE, 0);
        }
        long id = store.startAttempt(
                accountId, version(), positionKey, position.stage(), helpLevel, now());
        return new StartResult(StartOutcome.STARTED, id);
    }

    @Override
    @Transactional
    public CommitResult commit(String accountId, long attemptId, Response response) {
        requireAccount(accountId);
        ThinkingPracticeStore.AttemptRow attempt = store.attempt(accountId, attemptId).orElse(null);
        if (attempt == null) {
            return new CommitResult(CommitOutcome.NOT_FOUND, null);
        }
        Position position = content.position(attempt.positionKey()).orElse(null);
        if (attempt.state() != ThinkingPracticeStore.State.OPEN
                || attempt.contentVersion() != version()
                || position == null
                || position.stage() != attempt.stage()) {
            return new CommitResult(CommitOutcome.FINISHED, null);
        }
        if (!validResponse(response, attempt.stage())) {
            return new CommitResult(CommitOutcome.INVALID, null);
        }
        if (!response.moveNotSure()
                && !ThinkingPracticeContentLoader.isLegal(position.fen(), response.move())) {
            return new CommitResult(CommitOutcome.ILLEGAL_MOVE, null);
        }
        Reference reference = content.reference(position.key());
        MoveResult moveResult = response.moveNotSure()
                ? MoveResult.NOT_SURE
                : reference.acceptedMoves().contains(response.move())
                        ? MoveResult.CHECKED_ANSWER
                        : MoveResult.NOT_CHECKED;
        // A reference this account has already seen cannot be an independent result again.
        boolean seenBefore = store.hasCommitted(accountId, version(), position.key());
        ExerciseKind kind = attempt.stage() == Stage.FULL_ROUTINE && !seenBefore
                ? ExerciseKind.INDEPENDENT
                : ExerciseKind.ASSISTED;
        Map<Step, Answer> answers = new EnumMap<>(Step.class);
        response.answers().forEach((step, answer) -> answers.put(step, new Answer(
                answer.text() == null ? "" : answer.text().strip(), answer.notSure())));
        boolean committed = store.commit(
                accountId,
                attemptId,
                new ThinkingPracticeStore.Commit(
                        answers,
                        response.moveNotSure() ? null : response.move(),
                        moveResult,
                        kind,
                        seenBefore),
                now());
        if (!committed) {
            return new CommitResult(CommitOutcome.FINISHED, null);
        }
        String move = response.moveNotSure() ? null : response.move();
        return new CommitResult(CommitOutcome.COMMITTED, new Committed(
                attemptId,
                position.key(),
                move,
                move == null ? null : ThinkingPracticeContentLoader.san(position.fen(), move),
                moveResult,
                kind,
                seenBefore,
                reference));
    }

    @Override
    public ReferenceResult reference(String accountId, String positionKey) {
        requireAccount(accountId);
        Position position = content.position(positionKey).orElse(null);
        if (position == null) {
            return new ReferenceResult(ReferenceOutcome.NOT_FOUND, null);
        }
        if (position.stage() != Stage.WORKED_EXAMPLE
                && !store.hasCommitted(accountId, version(), positionKey)) {
            return new ReferenceResult(ReferenceOutcome.WITHHELD, null);
        }
        return new ReferenceResult(ReferenceOutcome.SHOWN, content.reference(positionKey));
    }

    @Override
    @Transactional
    public AssessmentOutcome assess(
            String accountId, long attemptId, Map<Step, SelfAssessment> assessments) {
        requireAccount(accountId);
        ThinkingPracticeStore.AttemptRow attempt = store.attempt(accountId, attemptId).orElse(null);
        if (attempt == null) {
            return AssessmentOutcome.NOT_FOUND;
        }
        if (attempt.state() != ThinkingPracticeStore.State.COMMITTED) {
            return AssessmentOutcome.NOT_COMMITTED;
        }
        if (assessments == null || assessments.isEmpty()
                || assessments.entrySet().stream().anyMatch(
                        entry -> entry.getKey() == null || entry.getValue() == null)
                || !attempt.answeredSteps().containsAll(assessments.keySet())) {
            return AssessmentOutcome.INVALID;
        }
        store.assess(accountId, attemptId, assessments);
        return AssessmentOutcome.SAVED;
    }

    /**
     * A prediction answers Choose only; a full routine answers all four steps. Each answer is
     * text or Not sure, and the move is given exactly when it is not Not sure.
     */
    private static boolean validResponse(Response response, Stage stage) {
        if (response == null || response.answers() == null) {
            return false;
        }
        Set<Step> expected = stage == Stage.PREDICTION ? PREDICTION_STEPS : ALL_STEPS;
        if (!response.answers().keySet().equals(expected)) {
            return false;
        }
        for (Answer answer : response.answers().values()) {
            if (answer == null) {
                return false;
            }
            String text = answer.text() == null ? "" : answer.text().strip();
            if (text.length() > MAX_ANSWER_LENGTH || (!answer.notSure() && text.isEmpty())) {
                return false;
            }
        }
        return response.moveNotSure() == (response.move() == null);
    }

    private int version() {
        return content.catalog().version();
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
