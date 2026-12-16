package com.chesstweek.accounts.web;

import java.time.Instant;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.api.Profiles;
import com.chesstweek.web.LoopbackRequestPolicy;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The local profile (platform upgrade Part 2.1): reading it, and creating it on first start. The
 * request filter has already required the install cookie, which is the only authorization a
 * local profile has; a write must also come from the app's own origin. The profile's internal
 * id is never sent.
 */
@RestController
public final class ProfileController {

    private final Profiles profiles;

    ProfileController(Profiles profiles) {
        this.profiles = profiles;
    }

    @GetMapping("/api/profile")
    public ResponseEntity<?> profile() {
        try {
            return TrainingRequests.ok(new ProfileResponse(profiles.current().map(ProfileBody::from).orElse(null)));
        } catch (DataAccessException exception) {
            return unavailable();
        }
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
                        TrainingRequests.created(new ProfileResponse(ProfileBody.from(created.profile())));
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

    public record ProfileBody(String displayName, Instant createdAt) {

        static ProfileBody from(Profile profile) {
            return new ProfileBody(profile.displayName(), profile.createdAt());
        }
    }
}
