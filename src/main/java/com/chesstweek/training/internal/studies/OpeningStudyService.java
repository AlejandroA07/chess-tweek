package com.chesstweek.training.internal.studies;

import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningStudies;
import com.chesstweek.training.internal.persistence.StudyStore;

/**
 * Adds, keeps, and finds the owner's Lichess studies. Downloads run one at a time and respect a
 * Lichess rate-limit wait; a study is replaced only after its new export has been read.
 */
@Service
public class OpeningStudyService implements OpeningStudies {

    static final String STARTER_RESOURCE = "training/starter-studies.json";
    private static final Duration WAIT = Duration.ofSeconds(30);
    private static final long DEFAULT_RETRY_SECONDS = 60;

    private final SourceClients client;
    private final StudyStore store;
    private final Clock clock;
    private final List<StarterStudy> starters;
    private final ObjectMapper objectMapper = JsonMapper.builder().build();
    private final ReentrantLock upstream = new ReentrantLock(true);
    private final AtomicReference<Instant> retryAllowedAt = new AtomicReference<>(Instant.EPOCH);

    @Autowired
    public OpeningStudyService(SourceClients client, StudyStore store) {
        this(client, store, Clock.systemUTC());
    }

    OpeningStudyService(SourceClients client, StudyStore store, Clock clock) {
        this.client = client;
        this.store = store;
        this.clock = clock;
        this.starters = loadStarters();
    }

    @Override
    public List<StarterStudy> starterStudies() {
        return starters;
    }

    @Override
    public List<Study> studies(String accountId) {
        return store.studies(accountId).stream().map(OpeningStudyService::study).toList();
    }

    @Override
    public AddResult add(String accountId, String studyId) {
        if (!OpeningStudies.validStudyId(studyId)) {
            return AddResult.failed(AddResult.Status.NOT_FOUND, null);
        }
        Long waiting = remainingWait();
        if (waiting != null) {
            return AddResult.failed(AddResult.Status.RATE_LIMITED, waiting);
        }
        try {
            if (!upstream.tryLock(WAIT.toMillis(), TimeUnit.MILLISECONDS)) {
                return AddResult.failed(AddResult.Status.UNAVAILABLE, null);
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return AddResult.failed(AddResult.Status.UNAVAILABLE, null);
        }
        // The limit is checked and the study stored under the lock, so two adds cannot pass it together.
        try {
            boolean known = store.study(accountId, studyId).isPresent();
            if (!known && store.studies(accountId).size() >= MAX_STUDIES) {
                return AddResult.failed(AddResult.Status.TOO_MANY, null);
            }
            return download(accountId, studyId);
        } finally {
            upstream.unlock();
        }
    }

    private AddResult download(String accountId, String studyId) {
        String pgn;
        try {
            Long waiting = remainingWait();
            if (waiting != null) {
                return AddResult.failed(AddResult.Status.RATE_LIMITED, waiting);
            }
            pgn = client.studyPgn(studyId);
        } catch (SourceClientException exception) {
            return switch (exception.reason()) {
                case NOT_FOUND -> AddResult.failed(AddResult.Status.NOT_FOUND, null);
                case REFUSED -> AddResult.failed(AddResult.Status.NOT_SHAREABLE, null);
                case RATE_LIMITED -> AddResult.failed(
                        AddResult.Status.RATE_LIMITED, waitAfterRateLimit(exception.retryAfterSeconds()));
                case INVALID_RESPONSE -> AddResult.failed(AddResult.Status.INVALID_RESPONSE, null);
                case UNAVAILABLE -> AddResult.failed(AddResult.Status.UNAVAILABLE, null);
            };
        }
        StudyPgn.Parsed parsed;
        try {
            parsed = StudyPgn.parse(studyId, pgn);
        } catch (RuntimeException exception) {
            return AddResult.failed(AddResult.Status.INVALID_RESPONSE, null);
        }
        if (parsed.chapters().isEmpty()) {
            return AddResult.failed(AddResult.Status.EMPTY, null);
        }
        Instant now = clock.instant();
        var chapters = new ArrayList<StudyStore.StoredChapter>();
        for (int index = 0; index < parsed.chapters().size(); index++) {
            StudyPgn.ParsedChapter chapter = parsed.chapters().get(index);
            chapters.add(new StudyStore.StoredChapter(
                    index, chapter.name(), chapter.url(), chapter.startFen(), chapter.intro(),
                    objectMapper.writeValueAsString(chapter.moves()), chapter.positionKeys()));
        }
        var stored = new StudyStore.StoredStudy(studyId, parsed.name(), parsed.author(), chapters.size(), now, now);
        store.replace(accountId, stored, chapters);
        return new AddResult(AddResult.Status.ADDED, study(store.study(accountId, studyId).orElse(stored)), null);
    }

    @Override
    public boolean remove(String accountId, String studyId) {
        return OpeningStudies.validStudyId(studyId) && store.delete(accountId, studyId);
    }

    @Override
    public List<Match> at(String accountId, ExplorerPosition position) {
        List<StudyStore.Hit> hits = store.hits(accountId, position.key(), MAX_MATCHES);
        if (hits.isEmpty()) {
            return List.of();
        }
        Map<String, Study> studies = new HashMap<>();
        store.studies(accountId).forEach(stored -> studies.put(stored.studyId(), study(stored)));
        var matches = new ArrayList<Match>();
        for (StudyStore.Hit hit : hits) {
            Study study = studies.get(hit.studyId());
            Optional<StudyStore.StoredChapter> chapter = store.chapter(accountId, hit.studyId(), hit.chapterIndex());
            if (study == null || chapter.isEmpty()) {
                continue;
            }
            List<ChapterMove> moves = moves(chapter.get().movesJson());
            int ply = Math.min(hit.ply(), moves.size());
            String comment = ply == 0 ? chapter.get().intro() : moves.get(ply - 1).comment();
            matches.add(new Match(
                    study, hit.chapterIndex(), chapter.get().name(), chapter.get().url(), ply, comment,
                    moves.subList(ply, Math.min(moves.size(), ply + NEXT_MOVES)).stream().map(ChapterMove::san).toList()));
        }
        return matches;
    }

    @Override
    public Optional<Chapter> chapter(String accountId, String studyId, int chapterIndex) {
        if (!OpeningStudies.validStudyId(studyId)) {
            return Optional.empty();
        }
        Optional<StudyStore.StoredStudy> study = store.study(accountId, studyId);
        if (study.isEmpty()) {
            return Optional.empty();
        }
        return store.chapter(accountId, studyId, chapterIndex).map(chapter -> new Chapter(
                study(study.get()), chapter.chapterIndex(), chapter.name(), chapter.url(), chapter.startFen(),
                chapter.intro(), moves(chapter.movesJson())));
    }

    private List<ChapterMove> moves(String json) {
        return List.of(objectMapper.readValue(json, ChapterMove[].class));
    }

    private static Study study(StudyStore.StoredStudy stored) {
        return new Study(stored.studyId(), stored.name(), stored.author(), stored.chapterCount(), stored.fetchedAt());
    }

    private Long remainingWait() {
        Duration remaining = Duration.between(clock.instant(), retryAllowedAt.get());
        if (remaining.isNegative() || remaining.isZero()) {
            return null;
        }
        return remaining.getNano() == 0 ? remaining.getSeconds() : remaining.getSeconds() + 1;
    }

    private long waitAfterRateLimit(Long retryAfterSeconds) {
        long delay = retryAfterSeconds == null ? DEFAULT_RETRY_SECONDS : Math.max(retryAfterSeconds, DEFAULT_RETRY_SECONDS);
        Instant allowedAt;
        try {
            allowedAt = clock.instant().plusSeconds(delay);
        } catch (ArithmeticException | DateTimeException exception) {
            allowedAt = Instant.MAX;
        }
        retryAllowedAt.accumulateAndGet(allowedAt, (existing, candidate) -> existing.isAfter(candidate) ? existing : candidate);
        return delay;
    }

    /** The shipped starter list; a malformed list stops startup. */
    private List<StarterStudy> loadStarters() {
        try (InputStream input = new ClassPathResource(STARTER_RESOURCE).getInputStream()) {
            JsonNode studies = objectMapper.readTree(input).get("studies");
            var list = new ArrayList<StarterStudy>();
            for (JsonNode node : studies) {
                var starter = new StarterStudy(
                        node.get("id").stringValue(), node.get("opening").stringValue(),
                        node.get("name").stringValue(), node.get("author").stringValue());
                if (!OpeningStudies.validStudyId(starter.id())
                        || list.stream().anyMatch(existing -> existing.id().equals(starter.id()))) {
                    throw new IllegalStateException("Invalid starter study list");
                }
                list.add(starter);
            }
            return List.copyOf(list);
        } catch (IOException | RuntimeException exception) {
            throw new IllegalStateException("The starter study list could not be read", exception);
        }
    }
}
