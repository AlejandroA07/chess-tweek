package com.chesstweek.openings.infrastructure;

import com.chesstweek.openings.application.SourceClientException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class HttpSourceClientsTest {

    private static final String STUDY_URL =
            "https://lichess.org/api/study/AbCd1234.pgn?clocks=false&comments=true&variations=false&orientation=false";

    @Test
    void downloadsAStudyWithTheApprovedUserAgentAndNoToken() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo(STUDY_URL))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("User-Agent", "chess-tweek (personal local app)"))
                .andExpect(headerDoesNotExist("Authorization"))
                .andRespond(withSuccess("1. d4 *", MediaType.parseMediaType("application/x-chess-pgn; charset=utf-8")));

        assertThat(clients(builder).studyPgn("AbCd1234")).isEqualTo("1. d4 *");
        upstream.verify();
    }

    @Test
    void namesStudyFailures() {
        assertStudyFailure(withStatus(HttpStatus.NOT_FOUND), SourceClientException.Reason.NOT_FOUND);
        assertStudyFailure(withStatus(HttpStatus.FORBIDDEN), SourceClientException.Reason.REFUSED);
        assertStudyFailure(withStatus(HttpStatus.TOO_MANY_REQUESTS), SourceClientException.Reason.RATE_LIMITED);
        assertStudyFailure(withStatus(HttpStatus.BAD_GATEWAY), SourceClientException.Reason.UNAVAILABLE);
        assertStudyFailure(withSuccess("<html>", MediaType.TEXT_HTML), SourceClientException.Reason.INVALID_RESPONSE);
        assertStudyFailure(withSuccess("x".repeat(HttpSourceClients.MAX_STUDY_BYTES + 1), MediaType.TEXT_PLAIN),
                SourceClientException.Reason.INVALID_RESPONSE);
        assertThatThrownBy(() -> clients(RestClient.builder()).studyPgn("../../x"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void asksWikibooksWhichTitlesExistWithEveryValueEncoded() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo("https://en.wikibooks.org/w/api.php?action=query&format=json&formatversion=2&prop=info"
                        + "&titles=Chess+Opening+Theory%2F1.+e4%2F1...e5%2F2.+Bc4%2F2...Nf6%2F3.+Bxf7%2B%7CChess+Opening+Theory%2F1.+e4"))
                .andExpect(header("User-Agent", "chess-tweek (personal local app)"))
                .andRespond(withSuccess("""
                        {"query": {"pages": [
                          {"title": "Chess Opening Theory/1. e4/1...e5/2. Bc4/2...Nf6/3. Bxf7+", "missing": true},
                          {"title": "Chess Opening Theory/1. e4", "lastrevid": 42},
                          {"title": "Chess Opening Theory/1. e4/1...e5/2. Bc4/2...Nf6", "lastrevid": 7, "redirect": true}
                        ]}}
                        """, MediaType.APPLICATION_JSON));

        assertThat(clients(builder).existingPages(List.of(
                "Chess Opening Theory/1. e4/1...e5/2. Bc4/2...Nf6/3. Bxf7+", "Chess Opening Theory/1. e4")))
                .containsExactly(java.util.Map.entry("Chess Opening Theory/1. e4", 42L));
        upstream.verify();
    }

    @Test
    void readsAPagesPlainTextAndRejectsUnexpectedAnswers() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo(org.hamcrest.Matchers.containsString("prop=extracts&explaintext=1")))
                .andRespond(withSuccess("{\"query\": {\"pages\": [{\"title\": \"T\", \"extract\": \"Text\"}]}}",
                        MediaType.APPLICATION_JSON));
        upstream.expect(requestTo(org.hamcrest.Matchers.containsString("prop=extracts")))
                .andRespond(withSuccess("{\"query\": {\"pages\": [{\"title\": \"T\", \"missing\": true}]}}",
                        MediaType.APPLICATION_JSON));
        upstream.expect(requestTo(org.hamcrest.Matchers.containsString("prop=extracts")))
                .andRespond(withSuccess("{\"query\": 5}", MediaType.APPLICATION_JSON));
        HttpSourceClients clients = clients(builder);

        assertThat(clients.pageText("T")).isEqualTo("Text");
        assertThatThrownBy(() -> clients.pageText("T")).isInstanceOfSatisfying(SourceClientException.class,
                exception -> assertThat(exception.reason()).isEqualTo(SourceClientException.Reason.NOT_FOUND));
        assertThatThrownBy(() -> clients.pageText("T")).isInstanceOfSatisfying(SourceClientException.class,
                exception -> assertThat(exception.reason()).isEqualTo(SourceClientException.Reason.INVALID_RESPONSE));
    }

    private static void assertStudyFailure(
            org.springframework.test.web.client.ResponseCreator response, SourceClientException.Reason reason) {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer upstream = MockRestServiceServer.bindTo(builder).build();
        upstream.expect(requestTo(STUDY_URL)).andRespond(response);
        assertThatThrownBy(() -> clients(builder).studyPgn("AbCd1234"))
                .isInstanceOfSatisfying(SourceClientException.class,
                        exception -> assertThat(exception.reason()).isEqualTo(reason));
    }

    private static HttpSourceClients clients(RestClient.Builder builder) {
        return new HttpSourceClients(builder.build(), Clock.fixed(Instant.parse("2026-11-30T12:00:00Z"), ZoneOffset.UTC));
    }
}
