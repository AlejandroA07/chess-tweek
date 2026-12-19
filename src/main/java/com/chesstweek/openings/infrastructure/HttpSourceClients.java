package com.chesstweek.openings.infrastructure;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import com.chesstweek.openings.api.OpeningStudies;
import com.chesstweek.openings.application.SourceClientException;
import com.chesstweek.openings.application.SourceClients;
import com.chesstweek.shared.http.RetryAfter;

/**
 * Asks lichess.org for study exports and en.wikibooks.org for opening pages, without the owner's
 * token. Hosts are fixed, redirects are not followed, and every body is bounded, decoded strictly,
 * and checked before use.
 */
@Component
final class HttpSourceClients implements SourceClients {

    static final String STUDY_ENDPOINT = "https://lichess.org/api/study/";
    static final URI WIKIBOOKS_API = URI.create("https://en.wikibooks.org/w/api.php");
    private static final MediaType PGN = MediaType.parseMediaType("application/x-chess-pgn");
    static final int MAX_STUDY_BYTES = 3 * 1024 * 1024;
    private static final int MAX_WIKI_BYTES = 512 * 1024;
    private static final int MAX_TITLES = 50;

    private final RestClient restClient;
    private final ObjectMapper objectMapper = JsonMapper.builder().build();
    private final Clock clock;

    HttpSourceClients() {
        this(createRestClient(), Clock.systemUTC());
    }

    HttpSourceClients(RestClient restClient, Clock clock) {
        this.restClient = restClient;
        this.clock = clock;
    }

    @Override
    public String studyPgn(String studyId) {
        if (!OpeningStudies.validStudyId(studyId)) {
            throw new IllegalArgumentException("Invalid study id");
        }
        URI uri = URI.create(STUDY_ENDPOINT + studyId + ".pgn?clocks=false&comments=true&variations=false&orientation=false");
        return get(uri, PGN, MAX_STUDY_BYTES, body -> body);
    }

    @Override
    public Map<String, Long> existingPages(List<String> titles) {
        if (titles.isEmpty() || titles.size() > MAX_TITLES) {
            throw new IllegalArgumentException("Between 1 and 50 titles");
        }
        URI uri = wikiUri("info", String.join("|", titles));
        return get(uri, MediaType.APPLICATION_JSON, MAX_WIKI_BYTES, body -> {
            var found = new LinkedHashMap<String, Long>();
            for (JsonNode page : pages(objectMapper.readTree(body))) {
                // A redirect (Wikibooks uses them for transpositions) has no text of its own.
                if (page.has("missing") || page.has("invalid") || page.path("redirect").asBoolean(false)) {
                    continue;
                }
                JsonNode title = page.get("title");
                JsonNode revision = page.get("lastrevid");
                if (title == null || !title.isString() || revision == null || !revision.canConvertToLong()) {
                    throw new IllegalArgumentException("Unexpected page");
                }
                found.put(title.stringValue(), revision.longValue());
            }
            return found;
        });
    }

    @Override
    public String pageText(String title) {
        URI uri = wikiUri("extracts", title);
        return get(uri, MediaType.APPLICATION_JSON, MAX_WIKI_BYTES, body -> {
            List<JsonNode> pages = pages(objectMapper.readTree(body));
            if (pages.size() != 1 || pages.getFirst().has("missing")) {
                throw new SourceClientException(SourceClientException.Reason.NOT_FOUND, null, null);
            }
            JsonNode extract = pages.getFirst().get("extract");
            if (extract == null || !extract.isString()) {
                throw new IllegalArgumentException("Page has no text");
            }
            return extract.stringValue();
        });
    }

    /**
     * Every value is form-encoded, so a "+" in a move such as "Bxf7+" is not read as a space and a
     * title cannot add parameters.
     */
    static URI wikiUri(String prop, String titles) {
        String query = "action=query&format=json&formatversion=2&prop=" + prop
                + (prop.equals("extracts") ? "&explaintext=1&exsectionformat=plain" : "")
                + "&titles=" + java.net.URLEncoder.encode(titles, StandardCharsets.UTF_8);
        return URI.create(WIKIBOOKS_API + "?" + query);
    }

    private static List<JsonNode> pages(JsonNode root) {
        JsonNode pages = root == null ? null : root.path("query").get("pages");
        if (pages == null || !pages.isArray() || pages.size() > MAX_TITLES) {
            throw new IllegalArgumentException("Unexpected Wikibooks answer");
        }
        var list = new java.util.ArrayList<JsonNode>();
        pages.forEach(page -> {
            if (!page.isObject()) {
                throw new IllegalArgumentException("Unexpected Wikibooks page");
            }
            list.add(page);
        });
        return list;
    }

    private <T> T get(URI uri, MediaType expected, int maxBytes, Function<String, T> parse) {
        try {
            return restClient.get()
                    .uri(uri)
                    .headers(headers -> {
                        headers.set(HttpHeaders.USER_AGENT, USER_AGENT);
                        headers.setAccept(List.of(expected));
                    })
                    .exchange((request, response) -> {
                        int status = response.getStatusCode().value();
                        if (status == 404) {
                            throw failure(SourceClientException.Reason.NOT_FOUND, null, null);
                        }
                        if (status == 401 || status == 403) {
                            throw failure(SourceClientException.Reason.REFUSED, null, null);
                        }
                        if (status == 429) {
                            throw failure(SourceClientException.Reason.RATE_LIMITED,
                                    RetryAfter.parse(response.getHeaders().getFirst("Retry-After"), clock.instant()),
                                    null);
                        }
                        if (!response.getStatusCode().is2xxSuccessful()) {
                            throw failure(SourceClientException.Reason.UNAVAILABLE, null, null);
                        }
                        MediaType type = response.getHeaders().getContentType();
                        if (type == null || !(expected.isCompatibleWith(type)
                                || (expected.equals(PGN) && MediaType.TEXT_PLAIN.isCompatibleWith(type)))) {
                            throw failure(SourceClientException.Reason.INVALID_RESPONSE, null, null);
                        }
                        String body;
                        try {
                            body = readBounded(response.getBody(), maxBytes);
                        } catch (IOException exception) {
                            throw failure(SourceClientException.Reason.UNAVAILABLE, null, exception);
                        }
                        try {
                            return parse.apply(body);
                        } catch (SourceClientException exception) {
                            throw exception;
                        } catch (RuntimeException exception) {
                            throw failure(SourceClientException.Reason.INVALID_RESPONSE, null, exception);
                        }
                    });
        } catch (SourceClientException exception) {
            throw exception;
        } catch (RestClientException exception) {
            throw failure(SourceClientException.Reason.UNAVAILABLE, null, exception);
        }
    }

    private static String readBounded(InputStream input, int maxBytes) throws IOException {
        byte[] bytes = input.readNBytes(maxBytes + 1);
        if (bytes.length > maxBytes) {
            throw failure(SourceClientException.Reason.INVALID_RESPONSE, null, null);
        }
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException exception) {
            throw failure(SourceClientException.Reason.INVALID_RESPONSE, null, exception);
        }
    }

    private static SourceClientException failure(
            SourceClientException.Reason reason, Long retryAfterSeconds, Throwable cause) {
        return new SourceClientException(reason, retryAfterSeconds, cause);
    }

    private static RestClient createRestClient() {
        var httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        var requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(30));
        return RestClient.builder().requestFactory(requestFactory).build();
    }
}
