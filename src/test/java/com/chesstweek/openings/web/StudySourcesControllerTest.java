package com.chesstweek.openings.web;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningStudies;
import com.chesstweek.openings.api.OpeningTheoryPages;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class StudySourcesControllerTest {

    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final Instant FETCHED = Instant.parse("2026-11-30T12:00:00Z");
    private static final String AFTER_BF4 = "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2";
    private static final OpeningStudies.Study STUDY =
            new OpeningStudies.Study("KjivNw7F", "Ideas in the London System", "FunnyAnimatorJimTV", 2, 68, 3, FETCHED);

    private final List<String> calls = new ArrayList<>();
    private final List<String> authorizations = new ArrayList<>();
    private OpeningStudies.AddResult addResult = new OpeningStudies.AddResult(OpeningStudies.AddResult.Status.ADDED, STUDY, null);
    private OpeningTheoryPages.Answer page = new OpeningTheoryPages.Answer(OpeningTheoryPages.Answer.Status.FOUND,
            new OpeningTheoryPages.Page("Chess Opening Theory/1. d4/1...d5/2. Bf4",
                    "https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...d5/2._Bf4", 3, "Text", FETCHED, false), null);

    @Test
    void listsTheStarterStudiesAndTheAccountsStudies() throws Exception {
        mvc(connected()).perform(get("/api/study/sources").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.starters[0].id").value("KjivNw7F"))
                .andExpect(jsonPath("$.starters[0].added").value(true))
                .andExpect(jsonPath("$.starters[1].added").value(false))
                .andExpect(jsonPath("$.starters[1].url").value("https://lichess.org/study/8isfzJc8"))
                .andExpect(jsonPath("$.studies[0].chapters").value(2))
                .andExpect(jsonPath("$.studies[0].sideLines").value(68))
                .andExpect(jsonPath("$.studies[0].sideLinesLeftOut").value(3))
                .andExpect(jsonPath("$.studies[0].url").value("https://lichess.org/study/KjivNw7F"))
                .andExpect(jsonPath("$.limit").value(OpeningStudies.MAX_STUDIES));
        assertThat(calls).containsExactly("studies owner-id");
    }

    @Test
    void addsAStudyFromAPastedLinkAndNamesEachProblem() throws Exception {
        mvc(connected()).perform(add("{\"link\":\"https://lichess.org/study/KjivNw7F/AbCdEfGh#4\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ideas in the London System"));
        assertThat(calls).containsExactly("add owner-id KjivNw7F");

        Object[][] cases = {
            {OpeningStudies.AddResult.Status.NOT_FOUND, 404, "study_not_found"},
            {OpeningStudies.AddResult.Status.NOT_SHAREABLE, 409, "study_not_shareable"},
            {OpeningStudies.AddResult.Status.TOO_MANY, 409, "too_many_studies"},
            {OpeningStudies.AddResult.Status.EMPTY, 409, "study_empty"},
            {OpeningStudies.AddResult.Status.INVALID_RESPONSE, 502, "invalid_lichess_response"},
            {OpeningStudies.AddResult.Status.UNAVAILABLE, 503, "lichess_unavailable"},
        };
        for (Object[] item : cases) {
            addResult = OpeningStudies.AddResult.failed((OpeningStudies.AddResult.Status) item[0], null);
            mvc(connected()).perform(add("{\"link\":\"KjivNw7F\"}"))
                    .andExpect(status().is((Integer) item[1]))
                    .andExpect(jsonPath("$.error").value((String) item[2]));
        }
        addResult = OpeningStudies.AddResult.failed(OpeningStudies.AddResult.Status.RATE_LIMITED, 70L);
        mvc(connected()).perform(add("{\"link\":\"KjivNw7F\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "70"))
                .andExpect(jsonPath("$.error").value("lichess_rate_limited"));
    }

    @Test
    void validatesLinksAndRequiresSameOriginBeforeTheSession() throws Exception {
        MockMvc mvc = mvc(connected());
        for (String body : new String[] {
            "{\"link\":\"https://evil.example/study/KjivNw7F\"}",
            "{\"link\":\"https://lichess.org/study/short\"}",
            "{\"link\":\"KjivNw7F; drop\"}",
            "{}",
        }) {
            mvc.perform(add(body)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("invalid_training_request"));
        }
        mvc.perform(post("/api/study/sources").cookie(SESSION).contentType(MediaType.APPLICATION_JSON)
                .content("{\"link\":\"KjivNw7F\"}")).andExpect(status().isForbidden());
        mvc.perform(delete("/api/study/sources/KjivNw7F").cookie(SESSION)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/study/sources/bad").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/study/sources/at").param("fen", "not a fen").cookie(SESSION))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/study/sources/KjivNw7F/chapters/64").cookie(SESSION))
                .andExpect(status().isBadRequest());
        for (String line : new String[] {"-1", "5001", "x"}) {
            mvc.perform(get("/api/study/sources/KjivNw7F/chapters/0").param("line", line).cookie(SESSION))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/study/wikibooks").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content("{\"moves\":[\"e2e5\"]}"))
                .andExpect(status().isBadRequest());

        assertThat(authorizations).isEmpty();
        assertThat(calls).isEmpty();

        for (String path : new String[] {
            "/api/study/sources", "/api/study/sources/at?fen=" + AFTER_BF4.replace(" ", "%20"),
            "/api/study/sources/KjivNw7F/chapters/0?line=1"}) {
            mvc(sealed -> LichessSessionAuthorization.disconnected(false)).perform(get(URI.create(path)).cookie(SESSION))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error").value("not_connected"));
        }
        assertThat(calls).isEmpty();
    }

    @Test
    void removesAStudy() throws Exception {
        mvc(connected()).perform(delete("/api/study/sources/KjivNw7F").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        mvc(connected()).perform(delete("/api/study/sources/AbCd1234").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("study_not_found"));
    }

    @Test
    void returnsTheChaptersAtAPositionAndAChapterWithItsPositions() throws Exception {
        mvc(connected()).perform(get("/api/study/sources/at").param("fen", AFTER_BF4).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.matches[0].study.name").value("Ideas in the London System"))
                .andExpect(jsonPath("$.matches[0].chapterName").value("Main ideas"))
                .andExpect(jsonPath("$.matches[0].main.ply").value(3))
                .andExpect(jsonPath("$.matches[0].main.comment").value("The London bishop."))
                .andExpect(jsonPath("$.matches[0].main.next[0]").value("Nf6"))
                .andExpect(jsonPath("$.chapterCount").value(21))
                .andExpect(jsonPath("$.matches[0].sideLineCount").value(4))
                .andExpect(jsonPath("$.matches[0].sideLines.length()").value(1))
                .andExpect(jsonPath("$.matches[0].sideLines[0].line").value(1))
                .andExpect(jsonPath("$.matches[0].sideLines[0].branchPly").value(3))
                .andExpect(jsonPath("$.matches[0].sideLines[0].firstSan").value("c5"))
                .andExpect(jsonPath("$.matches[0].sideLines[0].at.next[0]").value("c5"));

        mvc(connected()).perform(get("/api/study/sources/KjivNw7F/chapters/0").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moves.length()").value(3))
                .andExpect(jsonPath("$.moves[2].san").value("Bf4"))
                .andExpect(jsonPath("$.moves[2].fen").value(AFTER_BF4))
                .andExpect(jsonPath("$.moves[2].comment").value("The London bishop."));

        mvc(connected()).perform(get("/api/study/sources/KjivNw7F/chapters/0").param("line", "7").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.line").value(7))
                .andExpect(jsonPath("$.branchPly").value(2));

        mvc(connected()).perform(get("/api/study/sources/KjivNw7F/chapters/5").cookie(SESSION))
                .andExpect(status().isNotFound());
    }

    @Test
    void findsTheNearestWikibooksPageOnlyForLinesFromTheStart() throws Exception {
        mvc(connected()).perform(wikibooks("{\"from\":null,\"moves\":[\"d2d4\",\"d7d5\",\"c1f4\",\"g8f6\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("found"))
                .andExpect(jsonPath("$.page.plies").value(3))
                .andExpect(jsonPath("$.page.license").value("CC BY-SA 4.0"));
        assertThat(calls).containsExactly("wikibooks [d4, d5, Bf4, Nf6]");

        calls.clear();
        mvc(connected()).perform(wikibooks("{\"from\":\"" + AFTER_BF4 + "\",\"moves\":[\"g8f6\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("none"));
        mvc(connected()).perform(wikibooks("{\"moves\":[]}"))
                .andExpect(jsonPath("$.status").value("none"));
        assertThat(calls).isEmpty();

        page = OpeningTheoryPages.Answer.failed(OpeningTheoryPages.Answer.Status.UNAVAILABLE, null);
        mvc(connected()).perform(wikibooks("{\"moves\":[\"d2d4\"]}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("wikibooks_unavailable"));
        page = OpeningTheoryPages.Answer.failed(OpeningTheoryPages.Answer.Status.RATE_LIMITED, 20L);
        mvc(connected()).perform(wikibooks("{\"moves\":[\"d2d4\"]}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "20"));
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder add(String body) {
        return post("/api/study/sources").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder wikibooks(String body) {
        return post("/api/study/wikibooks").cookie(SESSION).header("Origin", ORIGIN)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private LichessSessionAuthorizer connected() {
        return sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        };
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        OpeningStudies studies = new OpeningStudies() {
            @Override
            public List<StarterStudy> starterStudies() {
                return List.of(
                        new StarterStudy("KjivNw7F", "London System", "Ideas in the London System", "FunnyAnimatorJimTV"),
                        new StarterStudy("8isfzJc8", "Caro-Kann Defense", "Learn the Caro-Kann like a BOSS", "NoseKnowsAll"));
            }

            @Override
            public List<Study> studies(String accountId) {
                calls.add("studies " + accountId);
                return List.of(STUDY);
            }

            @Override
            public AddResult add(String accountId, String studyId) {
                calls.add("add " + accountId + " " + studyId);
                return addResult;
            }

            @Override
            public boolean remove(String accountId, String studyId) {
                return studyId.equals("KjivNw7F");
            }

            @Override
            public Matches at(String accountId, ExplorerPosition position) {
                return new Matches(List.of(new Match(STUDY, 0, "Main ideas", "https://lichess.org/study/KjivNw7F/AbCdEfGh",
                        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
                        new LineAt(3, "The London bishop.", List.of("Nf6", "e3")),
                        List.of(new SideLineAt(1, 3, "c5", new LineAt(3, null, List.of("c5")))), 4)), 21);
            }

            @Override
            public Optional<Chapter> chapter(String accountId, String studyId, int chapterIndex, int line) {
                if (chapterIndex != 0) {
                    return Optional.empty();
                }
                return Optional.of(new Chapter(STUDY, 0, "Main ideas", "https://lichess.org/study/KjivNw7F/AbCdEfGh",
                        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "Intro", line, line == 0 ? 0 : 2, List.of(
                                new ChapterMove("d2d4", "d4", null), new ChapterMove("d7d5", "d5", null),
                                new ChapterMove("c1f4", "Bf4", "The London bishop."), new ChapterMove("a1a8", "Ra8", null))));
            }
        };
        OpeningTheoryPages pages = sanMoves -> {
            calls.add("wikibooks " + sanMoves);
            return page;
        };
        return MockMvcBuilders.standaloneSetup(new StudySourcesController(authorizer, studies, pages)).build();
    }
}
