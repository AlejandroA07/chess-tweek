package com.chesstweek.accounts.application;

import java.time.Clock;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;

/**
 * Who a request is for, from the local profile instead of Lichess (platform upgrade Part 2.1,
 * owner decisions 13 to 15). Once the profile's account ID is settled, {@link #authorize} names
 * it without asking Lichess, and {@link #authorizeConnected} asks Lichess only for its session.
 *
 * <p>The profile settles once, without moving any stored row: with no data, it keeps its own ID;
 * with data under one account ID, it adopts that ID, so the data stays where it is; with data
 * under several (more than one Lichess account was used), it adopts the ID of the Lichess account
 * connected at the next request, and the other accounts' data stays under their own IDs. Until it
 * settles, or when the profile cannot be read, requests are identified through Lichess, as before.
 *
 * <p>The profile belongs to one Lichess account: the one whose data it adopted, or the first one
 * connected. A request that needs Lichess while another Lichess account is connected stays under
 * that account's own ID, so its data is never mixed into the profile's (decision 14).
 */
@Service
@Primary
public class ProfileAuthorizer implements LichessSessionAuthorizer {

    private final ProfileStore profiles;
    private final AccountDataStore data;
    private final LichessSessionAuthorizer lichess;
    private final Clock clock;
    private volatile String settledId;
    private volatile String lichessAccountId;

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

    /**
     * A Lichess answer for the profile's account when the connected account is the profile's own;
     * any other answer is returned as it is.
     */
    private LichessSessionAuthorization connectedAs(LichessSessionAuthorization answer) {
        if (answer.type() != LichessSessionAuthorization.Type.CONNECTED) {
            return answer;
        }
        Optional<String> settled = settledId(answer.accountId());
        if (settled.isEmpty()) {
            return answer;
        }
        return answer.accountId().equals(profileLichessAccount(answer.accountId()))
                ? answer.forAccount(settled.get())
                : answer;
    }

    /** The profile's Lichess account, linking {@code connected} if it has none yet. */
    private String profileLichessAccount(String connected) {
        String known = lichessAccountId;
        if (known != null) {
            return known;
        }
        synchronized (this) {
            if (lichessAccountId == null) {
                try {
                    lichessAccountId = profiles.lichessAccountId().orElseGet(() -> profiles.linkLichess(connected));
                } catch (DataAccessException exception) {
                    // Unknown for now: the connected account keeps its own ID until it can be read.
                    return null;
                }
            }
            return lichessAccountId;
        }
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
                try {
                    settledId = profiles.settledId().or(() -> settle(connectedLichessId)).orElse(null);
                } catch (DataAccessException exception) {
                    // The profile cannot be read now: identify this request through Lichess.
                    return Optional.empty();
                }
            }
            return Optional.ofNullable(settledId);
        }
    }

    private Optional<String> settle(String connectedLichessId) {
        return profiles.find().flatMap(profile -> {
            Set<String> stored = data.accountIds();
            if (stored.isEmpty()) {
                return Optional.of(profiles.settle(profile.id(), connectedLichessId, clock.instant()));
            }
            if (stored.size() == 1) {
                String only = stored.iterator().next();
                return Optional.of(profiles.settle(only, only, clock.instant()));
            }
            if (connectedLichessId == null) {
                return Optional.empty();
            }
            // A Lichess account with no stored data starts fresh rather than joining another's.
            String chosen = stored.contains(connectedLichessId) ? connectedLichessId : profile.id();
            return Optional.of(profiles.settle(chosen, connectedLichessId, clock.instant()));
        });
    }
}
