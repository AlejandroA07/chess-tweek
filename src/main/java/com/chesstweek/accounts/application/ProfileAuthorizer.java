package com.chesstweek.accounts.application;

import java.time.Clock;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;

/**
 * Who a request is for, from the local profile instead of Lichess (platform upgrade Part 2.1,
 * owner decisions 13 and 14). Once the profile's account ID is settled, {@link #authorize} names
 * it without asking Lichess, and {@link #authorizeConnected} asks Lichess only for its session.
 *
 * <p>The profile settles once, without moving any stored row: with no data, it keeps its own ID;
 * with data under one account ID, it adopts that ID, so the data stays where it is; with data
 * under several (more than one Lichess account was used), it adopts the ID of the Lichess account
 * connected at the next request, and the other accounts' data stays under their own IDs, never
 * mixed in. Until it settles, requests are identified through Lichess, as before.
 */
@Service
@Primary
public class ProfileAuthorizer implements LichessSessionAuthorizer {

    private final ProfileStore profiles;
    private final AccountDataStore data;
    private final LichessSessionAuthorizer lichess;
    private final Clock clock;
    private volatile String settledId;

    @Autowired
    public ProfileAuthorizer(ProfileStore profiles, AccountDataStore data, LichessSessionService lichess) {
        this(profiles, data, lichess, Clock.systemUTC());
    }

    ProfileAuthorizer(ProfileStore profiles, AccountDataStore data, LichessSessionAuthorizer lichess, Clock clock) {
        this.profiles = profiles;
        this.data = data;
        this.lichess = lichess;
        this.clock = clock;
    }

    @Override
    public LichessSessionAuthorization authorize(String sealedSession) {
        Optional<String> settled = settledId(null);
        if (settled.isPresent()) {
            return LichessSessionAuthorization.local(settled.get());
        }
        return connectedAs(lichess.authorize(sealedSession));
    }

    @Override
    public LichessSessionAuthorization authorizeConnected(String sealedSession) {
        return connectedAs(lichess.authorize(sealedSession));
    }

    /** A Lichess answer for the profile's account, settling it with the connected account if needed. */
    private LichessSessionAuthorization connectedAs(LichessSessionAuthorization answer) {
        if (answer.type() != LichessSessionAuthorization.Type.CONNECTED) {
            return answer;
        }
        return settledId(answer.accountId()).map(answer::forAccount).orElse(answer);
    }

    /**
     * The profile's final account ID, settling it when it can be: {@code connectedLichessId} is
     * the connected Lichess account, or null when none is known.
     */
    private Optional<String> settledId(String connectedLichessId) {
        String known = settledId;
        if (known != null) {
            return Optional.of(known);
        }
        synchronized (this) {
            if (settledId == null) {
                settledId = profiles.settledId().or(() -> settle(connectedLichessId)).orElse(null);
            }
            return Optional.ofNullable(settledId);
        }
    }

    private Optional<String> settle(String connectedLichessId) {
        return profiles.find().flatMap(profile -> {
            Set<String> stored = data.accountIds();
            String chosen;
            if (stored.isEmpty()) {
                chosen = profile.id();
            } else if (stored.size() == 1) {
                chosen = stored.iterator().next();
            } else if (connectedLichessId == null) {
                return Optional.empty();
            } else {
                // A Lichess account with no stored data starts fresh rather than joining another's.
                chosen = stored.contains(connectedLichessId) ? connectedLichessId : profile.id();
            }
            return Optional.of(profiles.settle(chosen, clock.instant()));
        });
    }
}
