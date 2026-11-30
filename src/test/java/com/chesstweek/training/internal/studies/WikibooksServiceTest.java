package com.chesstweek.training.internal.studies;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.chesstweek.training.OpeningTheoryPages;
import com.chesstweek.training.OpeningTheoryPages.Answer;
import com.chesstweek.training.internal.persistence.WikibooksPageStore;

import static org.assertj.core.api.Assertions.assertThat;

class WikibooksServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");
    private static final List<String> LONDON = List.of("d4", "d5", "Bf4", "Nf6", "e3");

    private final FakeSources sources = new FakeSources();
    private final MemoryPages store = new MemoryPages();
    private final MutableClock clock = new MutableClock();

    @Test
    void namesPagesLikeWikibooks() {
        assertThat(OpeningTheoryPages.title(LONDON, 3)).isEqualTo("Chess Opening Theory/1. d4/1...d5/2. Bf4");
        assertThat(OpeningTheoryPages.url("Chess Opening Theory/1. e4/1...e5/2. Bc4/2...Nf6/3. Bxf7+"))
                .isEqualTo("https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4/1...e5/2._Bc4/2...Nf6/3._Bxf7+");
        assertThat(OpeningTheoryPages.prefixTitles(LONDON)).hasSize(5).first()
                .isEqualTo("Chess Opening Theory/1. d4/1...d5/2. Bf4/2...Nf6/3. e3");
    }

    @Test
    void findsTheLongestPageOfTheLineWithTwoRequestsAndSavesIt() {
        sources.pages.put("Chess Opening Theory/1. d4/1...d5", 1L);
        sources.pages.put("Chess Opening Theory/1. d4/1...d5/2. Bf4", 2L);
        var service = new WikibooksService(sources, store, clock);

        Answer answer = service.nearestPage(LONDON);
        Answer again = service.nearestPage(LONDON);

        assertThat(answer.status()).isEqualTo(Answer.Status.FOUND);
        assertThat(answer.page().title()).isEqualTo("Chess Opening Theory/1. d4/1...d5/2. Bf4");
        assertThat(answer.page().plies()).isEqualTo(3);
        assertThat(answer.page().url()).isEqualTo("https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...d5/2._Bf4");
        assertThat(answer.page().text()).isEqualTo("The London System is a solid setup.");
        assertThat(again.page()).isEqualTo(answer.page());
        assertThat(sources.calls).containsExactly("exists 5", "text Chess Opening Theory/1. d4/1...d5/2. Bf4");
    }

    @Test
    void remembersALineWithNoPageAndRefreshesAfterThirtyDays() {
        var service = new WikibooksService(sources, store, clock);

        assertThat(service.nearestPage(LONDON).status()).isEqualTo(Answer.Status.NONE);
        assertThat(service.nearestPage(LONDON).status()).isEqualTo(Answer.Status.NONE);
        assertThat(sources.calls).containsExactly("exists 5");

        clock.advance(Duration.ofDays(31));
        sources.pages.put("Chess Opening Theory/1. d4", 1L);
        assertThat(service.nearestPage(LONDON).page().plies()).isEqualTo(1);
    }

    @Test
    void showsAStaleCopyWhenWikibooksCannotBeReached() {
        sources.pages.put("Chess Opening Theory/1. d4", 1L);
        var service = new WikibooksService(sources, store, clock);
        service.nearestPage(LONDON);
        clock.advance(Duration.ofDays(40));
        sources.failure = new SourceClientException(SourceClientException.Reason.UNAVAILABLE, null, null);

        Answer stale = service.nearestPage(LONDON);
        Answer unknown = service.nearestPage(List.of("e4", "c6"));

        assertThat(stale.page().stale()).isTrue();
        assertThat(unknown.status()).isEqualTo(Answer.Status.UNAVAILABLE);
        sources.failure = new SourceClientException(SourceClientException.Reason.RATE_LIMITED, 30L, null);
        assertThat(service.nearestPage(List.of("e4", "c6")).retryAfterSeconds()).isEqualTo(30L);
    }

    @Test
    void cleansAndBoundsThePageText() {
        sources.pages.put("Chess Opening Theory/1. d4", 1L);
        sources.text = "Intro\u0007\n\n\n\n" + "x".repeat(30_000);
        Answer answer = new WikibooksService(sources, store, clock).nearestPage(LONDON);

        assertThat(answer.page().text()).startsWith("Intro\n\nx").hasSize(HttpSourceClients.MAX_PAGE_TEXT);
        assertThat(new WikibooksService(sources, store, clock).nearestPage(List.of()).status()).isEqualTo(Answer.Status.NONE);
    }

    private static final class MemoryPages implements WikibooksPageStore {

        private final Map<String, Entry> entries = new HashMap<>();

        @Override
        public Optional<Entry> find(String lineKey) {
            return Optional.ofNullable(entries.get(lineKey));
        }

        @Override
        public void put(String lineKey, Entry entry, int maxEntries) {
            entries.put(lineKey, entry);
        }
    }

    private static final class MutableClock extends Clock {

        private Instant now = NOW;

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
