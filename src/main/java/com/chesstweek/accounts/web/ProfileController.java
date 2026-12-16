package com.chesstweek.accounts.web;

import java.time.Instant;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.api.Profiles;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.LoopbackRequestPolicy;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The local profile (platform upgrade Parts 2.1 and 2.4): reading it, creating it on first start,
 * renaming it, and choosing which Lichess account imports into it. The request filter has already
 * required the install cookie, which is the only authorization a local profile has; a write must
 * also come from the app's own origin. The profile's internal id is never sent.
 */
@RestController
public final class ProfileController {

    private final Profiles profiles;
    /** Lichess itself, not the profile: the account a Lichess session is actually for. */
    private final LichessSessionAuthorizer lichess;

    ProfileController(Profiles profiles, @Qualifier("lichessSessionService") LichessSessionAuthorizer lichess) {
        this.profiles = profiles;
        this.lichess = lichess;
    }

    @GetMapping("/api/profile")
    public ResponseEntity<?> profile() {
        try {
            return TrainingRequests.ok(new ProfileResponse(profiles.current().map(this::body).orElse(null)));
        } catch (DataAccessException exception) {
            return unavailable();
        }
    }

    @PatchMapping("/api/profile")
    public ResponseEntity<?> rename(HttpServletRequest request, @RequestBody(required = false) CreateRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (body == null || !profiles.isValidName(body.displayName())) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        try {
            return profiles.rename(body.displayName())
                    .<ResponseEntity<?>>map(renamed -> TrainingRequests.ok(new ProfileResponse(body(renamed))))
                    .orElseGet(ProfileController::notFound);
        } catch (DataAccessException exception) {
            return unavailable();
        }
    }

    /**
     * Makes the Lichess account the request's session is for the one whose imports go into the
     * profile (owner decision 14). The account comes from Lichess, never from the request body.
     */
    @PostMapping("/api/profile/lichess-account")
    public ResponseEntity<?> useLichessAccount(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        LichessSessionAuthorization session = lichess.authorize(sealedSession);
        return switch (session.type()) {
            case CONNECTED -> {
                try {
                    if (profiles.current().isEmpty()) {
                        yield notFound();
                    }
                    profiles.useLichessAccount(session.accountId());
                    yield TrainingRequests.ok(new ProfileResponse(profiles.current().map(this::body).orElse(null)));
                } catch (DataAccessException exception) {
                    yield unavailable();
                }
            }
            case DISCONNECTED, LOCAL -> TrainingRequests.error(HttpStatus.UNAUTHORIZED, TrainingErrorCodes.NOT_CONNECTED);
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE ->
                    TrainingRequests.error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.SESSION_UNAVAILABLE);
        };
    }

    private ProfileBody body(Profile profile) {
        return new ProfileBody(profile.displayName(), profile.createdAt(), profiles.lichessAccount().orElse(null));
    }

    private static ResponseEntity<?> notFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PROFILE_NOT_FOUND);
    }

    @PostMapping("/api/profile")
    public ResponseEntity<?> create(HttpServletRequest request, @RequestBody(required = false) CreateRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (body == null || !profiles.isValidName(body.displayName())) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        try {
            return switch (profiles.create(body.displayName())) {
                case Profiles.Created created ->
                        TrainingRequests.created(new ProfileResponse(body(created.profile())));
                case Profiles.AlreadyExists ignored ->
                        TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.PROFILE_EXISTS);
            };
        } catch (DataAccessException exception) {
            return unavailable();
        }
    }

    /** A storage failure, reported without its detail. */
    private static ResponseEntity<?> unavailable() {
        return TrainingRequests.error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.TRAINING_UNAVAILABLE);
    }

    public record CreateRequest(String displayName) {}

    public record ProfileResponse(ProfileBody profile) {}

    /** {@code lichessAccount} is the Lichess account whose imports go into the profile, or null. */
    public record ProfileBody(String displayName, Instant createdAt, String lichessAccount) {}
}
