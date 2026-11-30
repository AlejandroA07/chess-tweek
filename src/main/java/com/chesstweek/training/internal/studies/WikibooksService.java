package com.chesstweek.training.internal.studies;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.training.OpeningTheoryPages;
import com.chesstweek.training.internal.persistence.WikibooksPageStore;

/**
 * Finds the nearest Wikibooks page with two requests: one asks which prefix titles of the line
 * exist, the other reads the longest one. Answers are saved for 30 days and shown as a stale copy
 * while Wikibooks cannot be reached. One request runs at a time.
 */
@Service
public class WikibooksService implements OpeningTheoryPages {

    static final Duration FRESH = Duration.ofDays(30);
    static final int MAX_ENTRIES = 2_000;
    private static final Duration WAIT = Duration.ofSeconds(20);

    private final SourceClients client;
    private final WikibooksPageStore store;
    private final Clock clock;
    private final ReentrantLock upstream = new ReentrantLock(true);

    @Autowired
    public WikibooksService(SourceClients client, WikibooksPageStore store) {
        this(client, store, Clock.systemUTC());
    }

    WikibooksService(SourceClients client, WikibooksPageStore store, Clock clock) {
        this.client = client;
        this.store = store;
        this.clock = clock;
    }

    @Override
    public Answer nearestPage(List<String> sanMoves) {
        List<String> line = sanMoves.subList(0, Math.min(sanMoves.size(), MAX_PLIES));
        if (line.isEmpty()) {
            return Answer.failed(Answer.Status.NONE, null);
        }
        String key = String.join(" ", line);
        Optional<WikibooksPageStore.Entry> saved = saved(key);
        if (saved.isPresent() && fresh(saved.get())) {
            return answer(saved.get(), false);
        }
        try {
            if (!upstream.tryLock(WAIT.toMillis(), TimeUnit.MILLISECONDS)) {
                return staleOr(saved, Answer.Status.UNAVAILABLE, null);
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return staleOr(saved, Answer.Status.UNAVAILABLE, null);
        }
        try {
            WikibooksPageStore.Entry entry;
            try {
                entry = fetch(line);
            } catch (SourceClientException exception) {
                return switch (exception.reason()) {
                    case RATE_LIMITED -> staleOr(saved, Answer.Status.RATE_LIMITED,
                            exception.retryAfterSeconds() == null ? 60L : exception.retryAfterSeconds());
                    case INVALID_RESPONSE -> staleOr(saved, Answer.Status.INVALID_RESPONSE, null);
                    case NOT_FOUND, REFUSED, UNAVAILABLE -> staleOr(saved, Answer.Status.UNAVAILABLE, null);
                };
            }
            try {
                store.put(key, entry, MAX_ENTRIES);
            } catch (DataAccessException | IllegalArgumentException exception) {
                // The page is still shown; it is fetched again next time.
            }
            return answer(entry, false);
        } finally {
            upstream.unlock();
        }
    }

    private WikibooksPageStore.Entry fetch(List<String> line) {
        List<String> titles = OpeningTheoryPages.prefixTitles(line);
        Map<String, Long> existing = client.existingPages(titles);
        for (int index = 0; index < titles.size(); index++) {
            String title = titles.get(index);
            if (existing.containsKey(title)) {
                String text = client.pageText(title);
                return new WikibooksPageStore.Entry(title, line.size() - index, bounded(text), clock.instant());
            }
        }
        return new WikibooksPageStore.Entry(null, 0, null, clock.instant());
    }

    private static String bounded(String text) {
        var kept = new StringBuilder(text.length());
        text.codePoints()
                .filter(point -> point == '\n' || !Character.isISOControl(point))
                .forEach(kept::appendCodePoint);
        String clean = kept.toString().replaceAll("\n{3,}", "\n\n").strip();
        int max = HttpSourceClients.MAX_PAGE_TEXT;
        return clean.length() <= max ? clean : clean.substring(0, max - 1).strip() + "…";
    }

    private Optional<WikibooksPageStore.Entry> saved(String key) {
        try {
            return store.find(key);
        } catch (DataAccessException exception) {
            return Optional.empty();
        }
    }

    private boolean fresh(WikibooksPageStore.Entry entry) {
        Instant now = clock.instant();
        return !entry.fetchedAt().isAfter(now) && Duration.between(entry.fetchedAt(), now).compareTo(FRESH) < 0;
    }

    private static Answer answer(WikibooksPageStore.Entry entry, boolean stale) {
        if (entry.title() == null) {
            return Answer.failed(Answer.Status.NONE, null);
        }
        return new Answer(Answer.Status.FOUND, new Page(
                entry.title(), OpeningTheoryPages.url(entry.title()), entry.plies(),
                entry.text() == null ? "" : entry.text(), entry.fetchedAt(), stale), null);
    }

    private static Answer staleOr(Optional<WikibooksPageStore.Entry> saved, Answer.Status status, Long retryAfter) {
        return saved.map(entry -> answer(entry, true)).orElse(Answer.failed(status, retryAfter));
    }
}
