package com.chesstweek.accounts.application;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.api.Profiles;
import com.chesstweek.accounts.domain.DisplayNames;

@Service
public class ProfileService implements Profiles {

    /** Fits the account-ID pattern every account-scoped store checks, {@code [A-Za-z0-9_-]{1,32}}. */
    private static final String ID_PREFIX = "profile-";
    private static final int ID_BYTES = 16;

    private final ProfileStore store;
    private final Clock clock;
    private final SecureRandom random;

    @Autowired
    public ProfileService(ProfileStore store) {
        this(store, Clock.systemUTC(), new SecureRandom());
    }

    ProfileService(ProfileStore store, Clock clock, SecureRandom random) {
        this.store = store;
        this.clock = clock;
        this.random = random;
    }

    @Override
    public Optional<Profile> current() {
        return store.find();
    }

    @Override
    public Creation create(String displayName) {
        Profile profile = new Profile(newId(), DisplayNames.normalize(displayName),
                clock.instant().truncatedTo(ChronoUnit.MILLIS));
        if (store.insertIfAbsent(profile)) {
            return new Created(profile);
        }
        return new AlreadyExists(store.find().orElseThrow());
    }

    @Override
    public Optional<Profile> rename(String displayName) {
        return store.rename(DisplayNames.normalize(displayName)) ? store.find() : Optional.empty();
    }

    @Override
    public Optional<String> lichessAccount() {
        return store.lichessAccountId();
    }

    @Override
    public void useLichessAccount(String lichessAccountId) {
        store.replaceLichess(lichessAccountId);
    }

    @Override
    public boolean isValidName(String displayName) {
        return DisplayNames.isValid(displayName);
    }

    private String newId() {
        byte[] bytes = new byte[ID_BYTES];
        random.nextBytes(bytes);
        return ID_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
