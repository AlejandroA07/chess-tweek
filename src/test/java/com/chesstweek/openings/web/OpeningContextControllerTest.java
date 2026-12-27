package com.chesstweek.openings.web;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.games.web.GameReviewControllerTest;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OpeningContextControllerTest {

    private static final String URL = "/api/games/lichess/game0001/left-theory";
    private static final String CHECK = "/api/games/lichess/game0001/repertoire-check";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final Instant FETCHED = Instant.parse("2026-11-27T10:00:00Z");

    private final List<String> reviews = new ArrayList<>();
    private final List<String> explorerCalls = new ArrayList<>();
    private GameReviews.GameReview review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "f2f3", "d7d5");
    private RuntimeException reviewFailure;
    /** Positions where the played move has a single Masters game, besides f3. */
    private final java.util.Map<String, String> overrides = new java.util.HashMap<>();
    private OpeningExplorer.Answer failure;

    private final List<String> lichessCalls = new ArrayList<>();
    private Integer ownerRating = null;
    private List<Repertoires.Detail> repertoires = List.of();

    @Test
    void aConnectedOwnerIsComparedWithLichessGamesAtTheirRating() throws Exception {
        ownerRating = 1500;

        mvc(connected()).perform(request())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.database").value("lichess"))
                .andExpect(jsonPath("$.ratingGroup").value(1400))
                .andExpect(jsonPath("$.move.san").value("f3"))
                .andExpect(content().string(not(containsString("liu_token"))));

        assertThat(explorerCalls).hasSize(3);
        assertThat(lichessCalls).hasSize(3).containsOnly("liu_token [1400] [blitz, classical, rapid]");
    }

    @Test
    void aMoveRarelyPlayedOnLichessHasLeftTheory() {
        assertThat(LeftTheory.RARE.left(null, 50)).isTrue();
        assertThat(LeftTheory.RARE.left(99L, 200)).isTrue();
        assertThat(LeftTheory.RARE.left(100L, 10_000)).isFalse();
        assertThat(LeftTheory.RARE.left(100L, 10_001)).isTrue();
    }

    @Test
    void namesTheMoveThatLeftTheOwnersRepertoire() throws Exception {
        repertoires = List.of(
                repertoire(1, "Other colour", Repertoires.Color.BLACK, "f2f3"),
                repertoire(2, "Short", Repertoires.Color.WHITE, "e2e4"),
                repertoire(3, "Advance", Repertoires.Color.WHITE, "e2e4", "c7c6", "d2d4", "d7d5"));

        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(get(CHECK).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.departure.repertoireId").value(3))
                .andExpect(jsonPath("$.departure.name").value("Advance"))
                .andExpect(jsonPath("$.departure.lineEnded").value(false))
                .andExpect(jsonPath("$.departure.ply").value(3))
                .andExpect(jsonPath("$.departure.byOwner").value(true))
                .andExpect(jsonPath("$.departure.san").value("f3"))
                .andExpect(jsonPath("$.departure.prepared[0]").value("d4"));

        repertoires = repertoires.subList(0, 2);
        mvc(connected()).perform(get(CHECK).cookie(SESSION))
                .andExpect(jsonPath("$.departure.lineEnded").value(true))
                .andExpect(jsonPath("$.departure.ply").value(1))
                .andExpect(jsonPath("$.departure.prepared").isEmpty());

        repertoires = List.of();
        mvc(connected()).perform(get(CHECK).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.departure").isEmpty());
        assertThat(explorerCalls).isEmpty();
    }

    @Test
    void anotherMoveOrderIntoAPreparedPositionIsStillPrepared() {
        GameReviews.GameReview game = GameReviewControllerTest.reviewOf("g1f3", "d7d5", "d2d4", "g8f6", "c1f4");
        Repertoires.Detail london =
                repertoire(1, "London", Repertoires.Color.WHITE, "d2d4", "d7d5", "g1f3", "g8f6", "c2c4");

        assertThat(RepertoireCheck.of(game.initialFen(), game.plies(), List.of(london)))
                .hasValueSatisfying(departure -> {
                    // 1. Nf3 is not prepared, but the game comes back into the line until 3. Bf4.
                    assertThat(departure.ply().ply()).isEqualTo(5);
                    assertThat(departure.prepared()).extracting(Repertoires.Move::san).containsExactly("c4");
                });
    }

    @Test
    void theRepertoireCheckNeedsAConnectionAKnownGameAndAValidAddress() throws Exception {
        mvc(sealed -> LichessSessionAuthorization.disconnected(false)).perform(get(CHECK))
                .andExpect(status().isUnauthorized());
        mvc(connected()).perform(get("/api/games/elsewhere/game0001/repertoire-check").cookie(SESSION))
                .andExpect(status().isBadRequest());
        assertThat(reviews).isEmpty();
        review = null;
        mvc(connected()).perform(get(CHECK).cookie(SESSION))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("game_not_found"));
    }

    @Test
    void findsWhereTheOwnerLeftTheoryWithTheTokenOnlyOnTheServer() throws Exception {
        mvc(connected()).perform(request())
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.status").value("left_theory"))
                .andExpect(jsonPath("$.checkedPlies").value(3))
                .andExpect(jsonPath("$.stale").value(false))
                .andExpect(jsonPath("$.move.ply").value(3))
                .andExpect(jsonPath("$.move.color").value("white"))
                .andExpect(jsonPath("$.move.byOwner").value(true))
                .andExpect(jsonPath("$.move.san").value("f3"))
                .andExpect(jsonPath("$.move.uci").value("f2f3"))
                .andExpect(jsonPath("$.move.fenBefore").value(review.plies().get(1).fen()))
                .andExpect(jsonPath("$.move.playedGames").value(1))
                .andExpect(jsonPath("$.move.positionGames").value(901))
                .andExpect(jsonPath("$.move.mainMoves[0].san").value("d4"))
                .andExpect(jsonPath("$.move.mainMoves[0].games").value(900))
                .andExpect(content().string(not(containsString("liu_token"))));

        assertThat(reviews).containsExactly("owner-id lichess:game0001 null");
        assertThat(explorerCalls).containsExactly(
                review.initialFen(),
                review.plies().get(0).fen(),
                review.plies().get(1).fen());
    }

    @Test
    void saysWhenTheOpponentLeftTheory() throws Exception {
        review = GameReviewControllerTest.reviewOf("e2e4", "f7f6", "d2d4");
        overrides.put(review.plies().get(0).fen(), "f7f6");

        mvc(connected()).perform(request())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.move.ply").value(2))
                .andExpect(jsonPath("$.move.color").value("black"))
                .andExpect(jsonPath("$.move.byOwner").value(false))
                .andExpect(jsonPath("$.move.playedGames").value(1));
    }

    @Test
    void reportsAGameThatStayedInTheory() throws Exception {
        review = GameReviewControllerTest.reviewOf("e2e4", "c7c6", "d2d4");

        mvc(connected()).perform(request())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("in_theory"))
                .andExpect(jsonPath("$.checkedPlies").value(3))
                .andExpect(jsonPath("$.move").isEmpty());
    }

    @Test
    void acceptsOnlySameOriginPosts() throws Exception {
        MockMvc mvc = mvc(connected());

        mvc.perform(post(URL).cookie(SESSION)).andExpect(status().isForbidden());
        mvc.perform(post(URL).cookie(SESSION).header("Origin", "https://example.com"))
                .andExpect(status().isForbidden());
        mvc.perform(post(URL).cookie(SESSION).header("Origin", ORIGIN).header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden());
        mvc.perform(get(URL).cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isMethodNotAllowed());

        assertThat(reviews).isEmpty();
        assertThat(explorerCalls).isEmpty();
    }

    @Test
    void rejectsAnInvalidGameBeforeAuthorizing() throws Exception {
        var authorizations = new ArrayList<String>();
        MockMvc mvc = mvc(sealed -> {
            authorizations.add(sealed);
            return LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
        });

        mvc.perform(post("/api/games/lichess/short/left-theory").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_review_request"));
        mvc.perform(post("/api/games/elsewhere/game0001/left-theory").cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isBadRequest());

        assertThat(authorizations).isEmpty();
        assertThat(explorerCalls).isEmpty();
    }

    @Test
    void findsWhereTheOwnerLeftTheoryWithTheLocalProfileAlone() throws Exception {
        // The Masters explorer answers without a login, so Lichess is not needed (owner decision 19).
        mvc(sealed -> LichessSessionAuthorization.local("owner-id")).perform(request())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("left_theory"))
                .andExpect(jsonPath("$.move.san").value("f3"));
        assertThat(reviews).isNotEmpty();
    }

    @Test
    void requiresAConnectedSessionBeforeReadingOrAsking() throws Exception {
        mvc(sealed -> LichessSessionAuthorization.disconnected(true)).perform(request())
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("not_connected"))
                .andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        mvc(sealed -> LichessSessionAuthorization.unavailable()).perform(request())
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("session_unavailable"));

        assertThat(reviews).isEmpty();
        assertThat(explorerCalls).isEmpty();
    }

    @Test
    void reportsMissingGamesGamesWithoutMovesAndReadFailures() throws Exception {
        review = null;
        mvc(connected()).perform(request())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("game_not_found"));

        review = new GameReviews.GameReview(GameReviewControllerTest.game(), null, List.of(), null, null, null, null);
        mvc(connected()).perform(request())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("opening_context_unavailable"));

        reviewFailure = new DataAccessResourceFailureException("private database detail");
        mvc(connected()).perform(request())
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("review_unavailable"))
                .andExpect(content().string(not(containsString("private database detail"))));

        assertThat(explorerCalls).isEmpty();
    }

    @Test
    void mapsLichessFailuresToTheExplorerCodes() throws Exception {
        failure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.RATE_LIMITED, 75L);
        mvc(connected()).perform(request())
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "75"))
                .andExpect(jsonPath("$.error").value("lichess_rate_limited"));
        assertThat(explorerCalls).hasSize(1);

        failure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAVAILABLE, null);
        mvc(connected()).perform(request())
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("lichess_unavailable"));

        failure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.INVALID_RESPONSE, null);
        mvc(connected()).perform(request())
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("invalid_lichess_response"));

        failure = OpeningExplorer.Answer.failed(OpeningExplorer.Answer.Status.UNAUTHORIZED, null);
        mvc(connected()).perform(request())
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("lichess_explorer_refused"))
                .andExpect(header().doesNotExist("Set-Cookie"));
    }

    private static MockHttpServletRequestBuilder request() {
        return post(URL).cookie(SESSION).header("Origin", ORIGIN);
    }

    private static LichessSessionAuthorizer connected() {
        return sealed -> LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    }

    private MockMvc mvc(LichessSessionAuthorizer authorizer) {
        GameReviews reviewsFake = (accountId, game, side) -> {
            reviews.add(accountId + " " + game.source().value() + ":" + game.id() + " " + side);
            if (reviewFailure != null) {
                throw reviewFailure;
            }
            return Optional.ofNullable(review).map(this::rated);
        };
        OpeningExplorer explorer = new OpeningExplorer() {
            @Override
            public Answer masters(ExplorerPosition position) {
                explorerCalls.add(position.fen());
                if (failure != null) {
                    return failure;
                }
                // d4 is the main move everywhere; f3 has a single game, every other move 100.
                String played = playedFrom(position.fen());
                var moves = new ArrayList<NextMove>();
                moves.add(new NextMove("d2d4", "d4", 2450, new Results(900, 0, 0), null));
                if (!played.equals("d2d4")) {
                    moves.add(new NextMove(played, played, 2400,
                            new Results(played.equals("f2f3") || played.equals(overrides.get(position.fen())) ? 1 : 100, 0, 0),
                            null));
                }
                long total = moves.stream().mapToLong(move -> move.results().white()).sum();
                return Answer.success(new Statistics(null, new Results(total, 0, 0), moves, List.of(), FETCHED, false));
            }

            @Override
            public Answer lichess(String accessToken, ExplorerPosition position, Set<Speed> speeds,
                    Set<RatingGroup> ratings) {
                lichessCalls.add(accessToken + " " + ratings.stream().map(RatingGroup::lowest).toList() + " "
                        + speeds.stream().map(Speed::value).sorted().toList());
                return masters(position);
            }

            @Override
            public GameAnswer mastersGame(String gameId) {
                throw new AssertionError("No game is downloaded");
            }
        };
        return MockMvcBuilders.standaloneSetup(new OpeningContextController(
                authorizer, reviewsFake, explorer, repertoiresFake())).build();
    }

    /** The review with the owner's rating in the game; without one, Masters games are asked. */
    private GameReviews.GameReview rated(GameReviews.GameReview stored) {
        CatalogGame game = stored.game();
        return new GameReviews.GameReview(
                new CatalogGame(game.ref(), game.playedAt(), game.lastMoveAt(), game.status(), game.ownerResult(),
                        game.ownerColor(), ownerRating, null, game.opponent(), game.speed(), game.rated(),
                        game.variant(), game.timeControl(), game.opening(), game.phaseDivision(), game.movesSan(),
                        game.pgn(), game.clocks(), game.analysisEligible()),
                stored.initialFen(), stored.plies(), stored.phases(), stored.myMoves(), stored.opponentMoves(),
                stored.selected());
    }

    /** Only listing and reading repertoires is expected. */
    private Repertoires repertoiresFake() {
        return (Repertoires) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] {Repertoires.class},
                (proxy, method, arguments) -> switch (method.getName()) {
                    case "list" -> repertoires.stream().map(Repertoires.Detail::summary).toList();
                    case "detail" -> repertoires.stream()
                            .filter(detail -> detail.summary().id() == (long) arguments[1]).findFirst();
                    default -> throw new AssertionError(method.getName());
                });
    }

    private static Repertoires.Detail repertoire(long id, String name, Repertoires.Color color, String... line) {
        GameReviews.GameReview played = GameReviewControllerTest.reviewOf(line);
        var moves = new ArrayList<Repertoires.Move>();
        String from = played.initialFen();
        for (GameReviews.Ply ply : played.plies()) {
            moves.add(new Repertoires.Move(from, ply.uci(), ply.san(), ply.fen(), ply.color().equals(color.value())));
            from = ply.fen();
        }
        return new Repertoires.Detail(new Repertoires.Summary(id, name, "", "", color, List.of(), moves.size(), 1_000, FETCHED),
                played.initialFen(), List.of(), moves);
    }

    private String playedFrom(String fen) {
        for (var ply : review.plies()) {
            String before = ply.ply() == 1 ? review.initialFen() : review.plies().get(ply.ply() - 2).fen();
            if (before.equals(fen)) {
                return ply.uci();
            }
        }
        throw new AssertionError("Unexpected position " + fen);
    }
}
