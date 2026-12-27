package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.List;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.Repertoires.Color;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OpeningCardsControllerTest {

    private static final String PATH = "/api/openings/cards";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");
    private static final String ITALIAN = card("Italian_Game", "Italian Game",
            "{\"key\":\"Italian_Game_Evans_Gambit\",\"name\":\"Italian Game Evans Gambit\"}");

    @Test
    void savesAndReturnsTheAccountsCards() throws Exception {
        var cards = new FakeCards();
        MockMvc mvc = mvc(CONNECTED, cards);

        mvc.perform(get(PATH).cookie(SESSION)).andExpect(status().isOk()).andExpect(jsonPath("$.cards").isEmpty());
        mvc.perform(put(PATH).cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body(ITALIAN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cards[0].line.length()").value(5));
        mvc.perform(get(PATH).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cards[0].key").value("Italian_Game"))
                .andExpect(jsonPath("$.cards[0].line[4]").value("f1c4"))
                .andExpect(jsonPath("$.cards[0].side").value("white"))
                .andExpect(jsonPath("$.cards[0].variations[0].name").value("Italian Game Evans Gambit"))
                .andExpect(jsonPath("$.cards[0].studies[0]").value("AbCd1234"))
                .andExpect(jsonPath("$.cards[0].repertoires[0]").value(7))
                .andExpect(jsonPath("$.cards[0].variations[0].line[6]").value("b2b4"));
        assertThat(cards.accounts).containsExactly("owner-id", "owner-id", "owner-id", "owner-id");
    }

    @Test
    void savesTheSideTheOwnerPlays() throws Exception {
        var cards = new FakeCards();
        MockMvc mvc = mvc(CONNECTED, cards);

        mvc.perform(put(PATH).cookie(SESSION).header("Origin", ORIGIN).contentType(MediaType.APPLICATION_JSON)
                        .content(body(ITALIAN.replace("\"variations\"", "\"side\":\"black\",\"variations\""))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cards[0].side").value("black"));
        assertThat(cards.saved.getFirst().side()).isEqualTo(Color.BLACK);
        // Not chosen: the side that makes the opening's last move.
        mvc.perform(put(PATH).cookie(SESSION).header("Origin", ORIGIN).contentType(MediaType.APPLICATION_JSON)
                        .content(body(card("Sicilian_Defense", "Sicilian Defense", ""))))
                .andExpect(jsonPath("$.cards[0].side").value("black"));
        mvc.perform(put(PATH).cookie(SESSION).header("Origin", ORIGIN).contentType(MediaType.APPLICATION_JSON)
                        .content(body(card("Unknown_Opening", "Unknown Opening", ""))))
                .andExpect(jsonPath("$.cards[0].side").value("white"));
    }

    @Test
    void refusesOtherOriginsAndInvalidCards() throws Exception {
        var cards = new FakeCards();
        MockMvc mvc = mvc(CONNECTED, cards);

        mvc.perform(put(PATH).cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON).content(body(ITALIAN)))
                .andExpect(status().isForbidden());
        mvc.perform(put(PATH).cookie(SESSION).contentType(MediaType.APPLICATION_JSON).content(body(ITALIAN)))
                .andExpect(status().isForbidden());

        List<String> tooMany = new ArrayList<>();
        List<String> tooManyVariations = new ArrayList<>();
        for (int index = 0; index <= 100; index++) {
            tooMany.add(card("Opening_" + index, "Opening", ""));
            tooManyVariations.add("{\"key\":\"V" + index + "\",\"name\":\"V\"}");
        }
        for (String body : List.of(
                "{}",
                body("null"),
                body(ITALIAN.replace("\"variations\"", "\"side\":\"both\",\"variations\"")),
                body(ITALIAN + "," + ITALIAN),
                body(card("../secret", "Bad key", "")),
                body(card("Italian_Game", " ", "")),
                body(card("Italian_Game", "bell\\u0007", "")),
                body(card("Italian_Game", "x".repeat(301), "")),
                body("{\"key\":\"Italian_Game\",\"name\":\"Italian Game\"}"),
                body(card("Italian_Game", "Italian Game", "{\"key\":\"bad key\",\"name\":\"V\"}")),
                body(card("Italian_Game", "Italian Game", "{\"key\":\"V\",\"name\":\"V\"},{\"key\":\"V\",\"name\":\"V\"}")),
                body(card("Italian_Game", "Italian Game", String.join(",", tooManyVariations))),
                body(connected("null", "[]")),
                body(connected("[]", "null")),
                body(connected("[\"../secret\"]", "[]")),
                body(connected("[\"AbCd1234\",\"AbCd1234\"]", "[]")),
                body(connected("[]", "[7,7]")),
                body(connected("[]", "[null]")),
                body(String.join(",", tooMany)))) {
            mvc.perform(put(PATH).cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertThat(cards.accounts).isEmpty();
    }

    @Test
    void requiresTheAccount() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(false);
        var cards = new FakeCards();
        MockMvc mvc = mvc(disconnected, cards);

        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(put(PATH).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body(ITALIAN)))
                .andExpect(status().isUnauthorized());
        assertThat(cards.accounts).isEmpty();
    }

    private static String card(String key, String name, String variations) {
        return "{\"key\":\"" + key + "\",\"name\":\"" + name + "\",\"variations\":[" + variations
                + "],\"studies\":[\"AbCd1234\"],\"repertoires\":[7]}";
    }

    private static String connected(String studies, String repertoires) {
        return "{\"key\":\"Italian_Game\",\"name\":\"Italian Game\",\"variations\":[],\"studies\":" + studies
                + ",\"repertoires\":" + repertoires + "}";
    }

    private static String body(String cards) {
        return "{\"cards\":[" + cards + "]}";
    }

    private static MockMvc mvc(LichessSessionAuthorizer authorizer, OpeningCards cards) {
        return MockMvcBuilders.standaloneSetup(new OpeningCardsController(authorizer, cards)).build();
    }

    private static final class FakeCards implements OpeningCards {
        private final List<String> accounts = new ArrayList<>();
        private List<Card> saved = List.of();

        @Override
        public List<Card> cards(String accountId) {
            accounts.add(accountId);
            return saved;
        }

        @Override
        public void save(String accountId, List<Card> cards) {
            accounts.add(accountId);
            saved = cards;
        }
    }
}
