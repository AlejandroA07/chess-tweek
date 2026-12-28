package com.chesstweek.openings.web;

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
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.shared.chess.ExplorerPosition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OpeningNotesControllerTest {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final String ORIGIN = "http://127.0.0.1:8080";
    private static final Cookie SESSION = new Cookie("__Host-chess_tweek_session", "sealed-session");
    private static final LichessSessionAuthorizer CONNECTED = sealed ->
            LichessSessionAuthorization.connected("owner-id", "ChessOwner", "liu_token");

    @Test
    void returnsTheOwnersNoteAtAPosition() throws Exception {
        var notes = new FakeNotes();
        notes.current = new OpeningNotes.Note("Mine", Instant.parse("2026-11-27T10:00:00Z"));

        mvc(CONNECTED, notes).perform(get("/api/explorer/notes").param("fen", START).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.note.text").value("Mine"))
                .andExpect(jsonPath("$.note.updatedAt").value("2026-11-27T10:00:00Z"));
        assertThat(notes.calls).containsExactly("note owner-id");

        notes.current = null;
        mvc(CONNECTED, notes).perform(get("/api/explorer/notes").param("fen", START).cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.note").isEmpty());
    }

    @Test
    void listsEveryNoteWithItsOpeningAndTheStartOfItsText() throws Exception {
        var notes = new FakeNotes();
        Instant changed = Instant.parse("2026-12-28T10:00:00Z");
        String sicilian = "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
        String unnamed = "4k3/8/8/8/8/8/8/4K2R w - - 0 1";
        notes.all = List.of(
                new OpeningNotes.PositionNote(ExplorerPosition.parse(sicilian).orElseThrow(),
                        new OpeningNotes.Note("Plan\n\n  one", changed)),
                new OpeningNotes.PositionNote(ExplorerPosition.parse(unnamed).orElseThrow(),
                        new OpeningNotes.Note("\u265e".repeat(159) + "\ud83d\ude00" + "tail", changed)));

        mvc(CONNECTED, notes).perform(get("/api/explorer/notes/list").cookie(SESSION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notes.length()").value(2))
                .andExpect(jsonPath("$.notes[0].fen").value(sicilian))
                .andExpect(jsonPath("$.notes[0].opening.name").value("Sicilian Defense"))
                .andExpect(jsonPath("$.notes[0].excerpt").value("Plan one"))
                .andExpect(jsonPath("$.notes[0].updatedAt").value("2026-12-28T10:00:00Z"))
                .andExpect(jsonPath("$.notes[1].opening").isEmpty())
                .andExpect(jsonPath("$.notes[1].excerpt")
                        .value("\u265e".repeat(159) + "\ud83d\ude00" + "…"));
        assertThat(notes.calls).containsExactly("notes owner-id");
    }

    @Test
    void savesAndDeletesOnlyFromTheAppWithValidInput() throws Exception {
        var notes = new FakeNotes();
        MockMvc mvc = mvc(CONNECTED, notes);

        mvc.perform(put("/api/explorer/notes").cookie(SESSION).header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fen\":\"" + START + "\",\"text\":\"Plan\\nTwo\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/explorer/notes").param("fen", START).cookie(SESSION).header("Origin", ORIGIN))
                .andExpect(status().isNoContent());
        assertThat(notes.calls).containsExactly("save owner-id Plan\nTwo", "delete owner-id");

        mvc.perform(put("/api/explorer/notes").cookie(SESSION).header("Origin", "https://evil.example")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fen\":\"" + START + "\",\"text\":\"x\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/explorer/notes").param("fen", START).cookie(SESSION))
                .andExpect(status().isForbidden());
        for (String body : List.of(
                "{\"fen\":\"bad\",\"text\":\"x\"}",
                "{\"fen\":\"" + START + "\"}",
                "{\"fen\":\"" + START + "\",\"text\":\"" + "x".repeat(4001) + "\"}",
                "{\"fen\":\"" + START + "\",\"text\":\"bell\\u0007\"}")) {
            mvc.perform(put("/api/explorer/notes").cookie(SESSION).header("Origin", ORIGIN)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertThat(notes.calls).hasSize(2);
    }

    @Test
    void requiresAConnectedSession() throws Exception {
        LichessSessionAuthorizer disconnected = sealed -> LichessSessionAuthorization.disconnected(false);
        var notes = new FakeNotes();
        MockMvc mvc = mvc(disconnected, notes);

        mvc.perform(get("/api/explorer/notes").param("fen", START)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/explorer/notes/list")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/explorer/notes").param("fen", START).header("Origin", ORIGIN))
                .andExpect(status().isUnauthorized());
        mvc.perform(put("/api/explorer/notes").header("Origin", ORIGIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fen\":\"" + START + "\",\"text\":\"x\"}"))
                .andExpect(status().isUnauthorized());
        assertThat(notes.calls).isEmpty();
    }

    private static MockMvc mvc(LichessSessionAuthorizer authorizer, OpeningNotes notes) {
        return MockMvcBuilders.standaloneSetup(new OpeningNotesController(authorizer, notes)).build();
    }

    private static final class FakeNotes implements OpeningNotes {

        private final List<String> calls = new ArrayList<>();
        private Note current;
        private List<PositionNote> all = List.of();

        @Override
        public List<PositionNote> notes(String accountId) {
            calls.add("notes " + accountId);
            return all;
        }

        @Override
        public Optional<Note> note(String accountId, ExplorerPosition position) {
            calls.add("note " + accountId);
            return Optional.ofNullable(current);
        }

        @Override
        public void save(String accountId, ExplorerPosition position, String text) {
            calls.add("save " + accountId + " " + text);
        }

        @Override
        public void delete(String accountId, ExplorerPosition position) {
            calls.add("delete " + accountId);
        }
    }
}
