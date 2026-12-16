package com.chesstweek.web;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

import static org.assertj.core.api.Assertions.assertThat;

/** Requests from the local profile reach local features without Lichess (platform upgrade Part 2.1). */
class TrainingRequestsTest {

    /** The profile is known locally, and Lichess is not connected. */
    private static final LichessSessionAuthorizer LOCAL_ONLY = new LichessSessionAuthorizer() {
        @Override
        public LichessSessionAuthorization authorize(String sealedSession) {
            return LichessSessionAuthorization.local("owner");
        }

        @Override
        public LichessSessionAuthorization authorizeConnected(String sealedSession) {
            return LichessSessionAuthorization.disconnected(false);
        }
    };

    @Test
    void aLocalReadOrWriteRunsForTheProfileWithoutLichess() {
        var read = TrainingRequests.read(LOCAL_ONLY, null, account -> TrainingRequests.ok(account));
        var request = new MockHttpServletRequest("POST", "/api/x");
        request.addHeader("Origin", "http://127.0.0.1:8080");
        var write = TrainingRequests.write(request, LOCAL_ONLY, null, true, account -> TrainingRequests.ok(account));

        assertThat(read.getStatusCode().value()).isEqualTo(200);
        assertThat(read.getBody()).isEqualTo("owner");
        assertThat(write.getBody()).isEqualTo("owner");
    }

    @Test
    void aRequestThatNeedsLichessIsNotConnectedWithoutIt() {
        var read = TrainingRequests.readConnected(LOCAL_ONLY, null, authorization -> TrainingRequests.ok("ran"));

        assertThat(read.getStatusCode().value()).isEqualTo(401);
        assertThat(read.getBody()).isEqualTo(new TrainingRequests.TrainingError(TrainingErrorCodes.NOT_CONNECTED));
    }

    @Test
    void aLocalAccountNeverReachesAnActionThatNeedsLichessEvenIfAnAuthorizerAnswersLocal() {
        LichessSessionAuthorizer localEverywhere = sealed -> LichessSessionAuthorization.local("owner");

        var read = TrainingRequests.readConnected(localEverywhere, null,
                authorization -> TrainingRequests.ok(authorization.<String>useAccessToken(token -> token)));

        assertThat(read.getStatusCode().value()).isEqualTo(401);
        assertThat(read.getBody()).isEqualTo(new TrainingRequests.TrainingError(TrainingErrorCodes.NOT_CONNECTED));
    }
}
