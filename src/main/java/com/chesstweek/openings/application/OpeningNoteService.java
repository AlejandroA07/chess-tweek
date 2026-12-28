package com.chesstweek.openings.application;

import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.shared.chess.ExplorerPosition;

@Service
public class OpeningNoteService implements OpeningNotes {

    private final OpeningNoteStore store;
    private final Clock clock;

    @Autowired
    public OpeningNoteService(OpeningNoteStore store) {
        this(store, Clock.systemUTC());
    }

    OpeningNoteService(OpeningNoteStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    @Override
    public Optional<Note> note(String accountId, ExplorerPosition position) {
        Objects.requireNonNull(position);
        return store.find(accountId, position.key()).map(own -> new Note(own.text(), own.updatedAt()));
    }

    @Override
    public List<PositionNote> notes(String accountId) {
        return store.all(accountId).stream()
                .map(own -> new PositionNote(
                        ExplorerPosition.parse(own.fen())
                                .orElseThrow(() -> new IllegalStateException("Stored note position does not parse")),
                        new Note(own.text(), own.updatedAt())))
                .toList();
    }

    @Override
    public void save(String accountId, ExplorerPosition position, String text) {
        Objects.requireNonNull(position);
        if (!OpeningNotes.validText(text)) {
            throw new IllegalArgumentException("Invalid note text");
        }
        if (text.isBlank()) {
            store.delete(accountId, position.key());
        } else {
            store.put(accountId, position.key(), position.fen(), text, clock.instant());
        }
    }

    @Override
    public void delete(String accountId, ExplorerPosition position) {
        Objects.requireNonNull(position);
        store.delete(accountId, position.key());
    }
}
