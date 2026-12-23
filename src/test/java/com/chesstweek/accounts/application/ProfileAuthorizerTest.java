package com.chesstweek.accounts.application;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorization.Type;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;

class ProfileAuthorizerTest {

    private static final Instant NOW = Instant.parse("2026-12-16T10:00:00Z");
    private static final String OWN_ID = "profile-AAAAAAAAAAAAAAAAAAAAAA";

    @Test
    void withoutAProfileEveryRequestIsIdentifiedThroughLichessAsBefore() {
        var store = new FakeProfiles(null);
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("owner", "Owner", "token"));
        var authorizer = authorizer(store, Set.of("owner"), lichess);

        assertThat(authorizer.authorize("sealed").accountId()).isEqualTo("owner");
        lichess.answer = LichessSessionAuthorization.disconnected(false);
        assertThat(authorizer.authorize("sealed").type()).isEqualTo(Type.DISCONNECTED);
        assertThat(store.settled).isNull();
    }

    @Test
    void aCopyWithNoDataKeepsItsOwnIdAndStopsAskingLichess() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.disconnected(false));
        var authorizer = authorizer(store, Set.of(), lichess);

        var answer = authorizer.authorize("sealed");

        assertThat(answer.type()).isEqualTo(Type.LOCAL);
        assertThat(answer.accountId()).isEqualTo(OWN_ID);
        assertThat(store.settled).isEqualTo(OWN_ID);
        assertThat(lichess.calls).hasValue(0);
    }

    @Test
    void dataUnderOneAccountIsAdoptedSoItStaysWhereItIsWithoutAskingLichess() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.unavailable());
        var authorizer = authorizer(store, Set.of("owner"), lichess);

        var answer = authorizer.authorize("sealed");

        assertThat(answer.type()).isEqualTo(Type.LOCAL);
        assertThat(answer.accountId()).isEqualTo("owner");
        assertThat(store.settled).isEqualTo("owner");
        assertThat(lichess.calls).hasValue(0);
        // Lichess being unavailable no longer matters to a request that does not need it.
        assertThat(authorizer.authorize("sealed").knowsAccount()).isTrue();
    }

    @Test
    void dataUnderSeveralAccountsGoesToTheLargestAndTheConnectedAccountImportsIntoIt() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.disconnected(false));
        var authorizer = authorizer(store, Map.of("main-account", 12_108L, "alestream", 53L), lichess);

        var local = authorizer.authorize("sealed");
        assertThat(local.type()).isEqualTo(Type.LOCAL);
        assertThat(local.accountId()).isEqualTo("main-account");
        assertThat(store.settled).isEqualTo("main-account");
        assertThat(lichess.calls).hasValue(0);

        // The owner logs in with the smaller account: its Lichess requests go into the profile.
        lichess.answer = LichessSessionAuthorization.connected("alestream", "Alestream", "token");
        var connected = authorizer.authorizeConnected("sealed");
        assertThat(connected.type()).isEqualTo(Type.CONNECTED);
        assertThat(connected.accountId()).isEqualTo("main-account");
        // Lichess still names the owner by the connected account, so its ID is kept for that.
        assertThat(connected.lichessAccountId()).isEqualTo("alestream");
        assertThat(connected.<String>useAccessToken(token -> token)).isEqualTo("token");
        assertThat(store.lichess).isEqualTo("alestream");

        // A third account connected later stays apart.
        lichess.answer = LichessSessionAuthorization.connected("third", "Third", "token-3");
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo("third");
    }

    @Test
    void theMainAccountConnectedGetsItsSessionForTheProfile() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("main-account", "Main", "token"));
        var authorizer = authorizer(store, Map.of("main-account", 12_108L, "alestream", 53L), lichess);

        var connected = authorizer.authorizeConnected("sealed");

        assertThat(connected.accountId()).isEqualTo("main-account");
        assertThat(connected.<String>useAccessToken(token -> token)).isEqualTo("token");
    }

    @Test
    void aRequestThatNeedsLichessGetsTheSessionForTheProfilesAccount() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("owner", "Owner", "token"));
        var authorizer = authorizer(store, Set.of("owner"), lichess);
        authorizer.authorize("sealed");

        var connected = authorizer.authorizeConnected("sealed");

        assertThat(connected.type()).isEqualTo(Type.CONNECTED);
        assertThat(connected.accountId()).isEqualTo("owner");
        assertThat(connected.<String>useAccessToken(token -> token)).isEqualTo("token");
    }

    @Test
    void aRequestThatNeedsLichessIsNotConnectedWithoutIt() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.disconnected(true));
        var authorizer = authorizer(store, Set.of(), lichess);
        assertThat(authorizer.authorize("sealed").type()).isEqualTo(Type.LOCAL);

        var connected = authorizer.authorizeConnected("sealed");

        assertThat(connected.type()).isEqualTo(Type.DISCONNECTED);
        assertThat(connected.clearCookie()).isTrue();
    }

    @Test
    void aProfileSettledEarlierIsNotDecidedAgain() {
        var store = new FakeProfiles(OWN_ID);
        store.settled = "owner";
        var data = new CountingData(Map.of("someone-else", 5L));
        var authorizer = new ProfileAuthorizer(store, data,
                new FakeLichess(LichessSessionAuthorization.disconnected(false)), Clock.fixed(NOW, ZoneOffset.UTC));

        assertThat(authorizer.authorize("sealed").accountId()).isEqualTo("owner");
        assertThat(data.calls).hasValue(0);
    }

    @Test
    void anotherLichessAccountConnectedLaterKeepsItsOwnIdAndIsNeverMixedIn() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("owner", "Owner", "token"));
        var authorizer = authorizer(store, Set.of("owner"), lichess);
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo("owner");

        lichess.answer = LichessSessionAuthorization.connected("second-account", "Second", "token-2");
        var second = authorizer.authorizeConnected("sealed");

        assertThat(second.type()).isEqualTo(Type.CONNECTED);
        assertThat(second.accountId()).isEqualTo("second-account");
        // Local features still show the profile's own data.
        assertThat(authorizer.authorize("sealed").accountId()).isEqualTo("owner");
    }

    @Test
    void aNewCopyBelongsToTheFirstLichessAccountConnected() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.disconnected(false));
        var authorizer = authorizer(store, Set.of(), lichess);
        assertThat(authorizer.authorize("sealed").accountId()).isEqualTo(OWN_ID);

        lichess.answer = LichessSessionAuthorization.connected("first", "First", "token");
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo(OWN_ID);
        lichess.answer = LichessSessionAuthorization.connected("other", "Other", "token");
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo("other");
        assertThat(store.lichess).isEqualTo("first");
    }

    @Test
    void aProfileThatCannotBeReadFallsBackToLichessAndSettlesLater() {
        var store = new FakeProfiles(OWN_ID) {
            private boolean broken = true;

            @Override
            public Optional<String> settledId() {
                if (broken) {
                    broken = false;
                    throw new DataAccessResourceFailureException("database is locked");
                }
                return super.settledId();
            }
        };
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("owner", "Owner", "token"));
        var authorizer = authorizer(store, Set.of("owner"), lichess);

        var first = authorizer.authorize("sealed");
        assertThat(first.type()).isEqualTo(Type.CONNECTED);
        assertThat(first.accountId()).isEqualTo("owner");

        var later = authorizer.authorize("sealed");
        assertThat(later.type()).isEqualTo(Type.LOCAL);
        assertThat(later.accountId()).isEqualTo("owner");
    }

    @Test
    void switchingTheProfilesLichessAccountAppliesToTheNextRequest() {
        var store = new FakeProfiles(OWN_ID);
        var lichess = new FakeLichess(LichessSessionAuthorization.connected("first", "First", "token"));
        var authorizer = authorizer(store, Set.of(), lichess);
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo(OWN_ID);

        lichess.answer = LichessSessionAuthorization.connected("second", "Second", "token-2");
        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo("second");
        store.replaceLichess("second");

        assertThat(authorizer.authorizeConnected("sealed").accountId()).isEqualTo(OWN_ID);
    }

    private static ProfileAuthorizer authorizer(FakeProfiles store, Set<String> ids, LichessSessionAuthorizer lichess) {
        Map<String, Long> rows = new TreeMap<>();
        ids.forEach(id -> rows.put(id, 1L));
        return authorizer(store, rows, lichess);
    }

    private static ProfileAuthorizer authorizer(
            FakeProfiles store, Map<String, Long> rows, LichessSessionAuthorizer lichess) {
        return new ProfileAuthorizer(store, new CountingData(rows), lichess, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static final class FakeLichess implements LichessSessionAuthorizer {

        private LichessSessionAuthorization answer;
        private final AtomicInteger calls = new AtomicInteger();

        FakeLichess(LichessSessionAuthorization answer) {
            this.answer = answer;
        }

        @Override
        public LichessSessionAuthorization authorize(String sealedSession) {
            calls.incrementAndGet();
            return answer;
        }
    }

    private static final class CountingData implements AccountDataStore {

        private final Map<String, Long> rows;
        private final AtomicInteger calls = new AtomicInteger();

        CountingData(Map<String, Long> rows) {
            this.rows = rows;
        }

        @Override
        public Map<String, Long> rowsByAccount() {
            calls.incrementAndGet();
            return rows;
        }
    }

    private static class FakeProfiles implements ProfileStore {

        private final String id;
        private String settled;
        private String lichess;

        FakeProfiles(String id) {
            this.id = id;
        }

        @Override
        public Optional<Profile> find() {
            return Optional.ofNullable(id).map(value -> new Profile(settled == null ? value : settled, "Owner", NOW));
        }

        @Override
        public boolean insertIfAbsent(Profile profile) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<String> settledId() {
            return Optional.ofNullable(settled);
        }

        @Override
        public String settle(String accountId, String lichessAccountId, Instant at) {
            if (settled == null) {
                settled = accountId;
                lichess = lichessAccountId;
            }
            return settled;
        }

        @Override
        public Optional<String> lichessAccountId() {
            return Optional.ofNullable(lichess);
        }

        @Override
        public String linkLichess(String lichessAccountId) {
            if (lichess == null) {
                lichess = lichessAccountId;
            }
            return lichess;
        }

        @Override
        public void replaceLichess(String lichessAccountId) {
            lichess = lichessAccountId;
        }

        @Override
        public boolean rename(String displayName) {
            return id != null;
        }
    }
}
