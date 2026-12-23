package com.chesstweek.identity;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The clients the factory builds refuse oversized Lichess answers (issue #157, security review). */
class LichessHttpClientFactoryTest {

    private static final int OVER_LIMIT = (int) LichessHttpClientFactory.MAX_RESPONSE_BYTES + 1;

    @Test
    void anOversizedAccountAnswerIsTreatedAsLichessBeingUnavailable() {
        RestClient.Builder builder = LichessHttpClientFactory.create().mutate();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo("https://lichess.org/api/account")).andRespond(withSuccess(
                "{\"id\":\"owner\",\"username\":\"Owner\",\"bio\":\"" + "x".repeat(OVER_LIMIT) + "\"}",
                MediaType.APPLICATION_JSON));
        var client = new HttpLichessAccountClient(builder.build());

        assertThatThrownBy(() -> client.currentAccount("token"))
                .isInstanceOfSatisfying(LichessAccountException.class, exception -> {
                    assertThat(exception.unauthorized()).isFalse();
                    assertThat(exception.rateLimited()).isFalse();
                });
        upstream.verify();
    }

    @Test
    void anOversizedTokenAnswerIsNotTakenForARejectedAuthorization() {
        RestClient.Builder builder = LichessHttpClientFactory.create().mutate();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo("https://lichess.org/api/token")).andRespond(withSuccess(
                "{\"token_type\":\"Bearer\",\"access_token\":\"" + "x".repeat(OVER_LIMIT) + "\",\"expires_in\":60}",
                MediaType.APPLICATION_JSON));
        var client = new HttpLichessTokenClient(builder.build());

        assertThatThrownBy(() -> client.exchange("code", "verifier"))
                .isInstanceOfSatisfying(LichessTokenExchangeException.class,
                        exception -> assertThat(exception.authorizationRejected()).isFalse());
        upstream.verify();
    }

    @Test
    void anOrdinaryAccountAnswerStillPasses() {
        RestClient.Builder builder = LichessHttpClientFactory.create().mutate();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo("https://lichess.org/api/account")).andRespond(withSuccess(
                "{\"id\":\"owner\",\"username\":\"Owner\"}", MediaType.APPLICATION_JSON));

        assertThat(new HttpLichessAccountClient(builder.build()).currentAccount("token").username())
                .isEqualTo("Owner");
    }
}
