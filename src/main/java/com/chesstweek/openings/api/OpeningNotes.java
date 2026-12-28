package com.chesstweek.openings.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.shared.chess.ExplorerPosition;

/** The owner's notes on opening positions, one per position. The app brings none of its own. */
public interface OpeningNotes {

    /** The longest note the owner can save. */
    int MAX_TEXT_LENGTH = 4000;

    /** The note at a position, if any. */
    Optional<Note> note(String accountId, ExplorerPosition position);

    /** Every note of the account with its position, the last changed first. */
    List<PositionNote> notes(String accountId);

    /**
     * Saves the owner's text for a position; blank text removes the note.
     *
     * @throws IllegalArgumentException when the text is too long or holds control characters
     */
    void save(String accountId, ExplorerPosition position, String text);

    void delete(String accountId, ExplorerPosition position);

    record Note(String text, Instant updatedAt) {

        public Note {
            Objects.requireNonNull(text);
            Objects.requireNonNull(updatedAt);
        }
    }

    /** A note and the position it belongs to. */
    record PositionNote(ExplorerPosition position, Note note) {

        public PositionNote {
            Objects.requireNonNull(position);
            Objects.requireNonNull(note);
        }
    }

    /** Whether text may be saved as a note: bounded, with only line breaks and tabs as controls. */
    static boolean validText(String text) {
        return text != null
                && text.length() <= MAX_TEXT_LENGTH
                && text.codePoints().noneMatch(point ->
                        Character.isISOControl(point) && point != '\n' && point != '\t');
    }
}
