package com.chesstweek.practice.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

/**
 * The Imported page (docs/specs/imported-page.md): games and packages of positions the owner brings
 * in as PGN or FEN text, each import under a title of theirs. Every read and write is scoped to an
 * authorized account ID.
 */
public interface Imports {

    int MAX_TEXT = 2_000_000;
    int MAX_TITLE = 100;
    /** The most games and positions together in one import. */
    int MAX_ENTRIES = 2_000;
    int MAX_IMPORTS = 200;

    /** Reads the text and stores nothing. */
    Preview preview(String text);

    CreateResult create(String accountId, String title, String text);

    /** The account's imports, the newest first. */
    List<Summary> list(String accountId);

    Optional<Detail> detail(String accountId, long importId);

    /** One imported game with the import it belongs to. */
    Optional<GameDetail> game(String accountId, String gameId);

    DeleteOutcome delete(String accountId, long importId);

    /** Plays the solver's move at {@code ply} of a position's solution, 0 being its first move. */
    MoveResult move(String accountId, long importId, int number, int ply, String uci);

    /** A position's whole solution in UCI, which leaves it as shown; empty when it has none. */
    Optional<List<String>> showSolution(String accountId, long importId, int number);

    /** Marks a position without a solution as looked at; false when there is no such position. */
    boolean markSeen(String accountId, long importId, int number);

    /** Puts every position of the import back to still to do; false when there is no such import. */
    boolean restart(String accountId, long importId);

    static boolean validTitle(@Nullable String title) {
        return title != null && !title.isBlank() && title.length() <= MAX_TITLE && title.equals(title.strip())
                && title.codePoints().noneMatch(Character::isISOControl);
    }

    /** Why part of the text cannot be imported. */
    enum SkipReason {
        ILLEGAL_MOVE,
        UNREADABLE_POSITION,
        OTHER_VARIANT,
        NO_MOVES,
        TOO_LONG
    }

    /**
     * {@code number} is its place among everything the text holds, from 1; {@code label} names it by its
     * headers; {@code detail} is the move or position that could not be read, if any.
     */
    record Skipped(int number, String label, SkipReason reason, @Nullable String detail) {}

    /** {@code withSolution} counts the positions that are played; the others are only shown. */
    record Preview(ReadOutcome outcome, int games, int positions, int withSolution, List<Skipped> skipped) {

        public Preview {
            skipped = List.copyOf(skipped);
        }
    }

    enum ReadOutcome {
        READ,
        /** Nothing in the text can be imported. */
        EMPTY,
        /** More than {@value #MAX_ENTRIES} games and positions. */
        TOO_MANY
    }

    enum CreateOutcome {
        CREATED,
        EMPTY,
        TOO_MANY,
        /** The account already keeps {@value #MAX_IMPORTS} imports. */
        FULL
    }

    record CreateResult(CreateOutcome outcome, @Nullable Long importId) {}

    /** {@code done} counts the positions solved, shown or looked at. */
    record Summary(long id, String title, Instant createdAt, int games, int positions, int done) {}

    record Detail(long id, String title, Instant createdAt, List<Game> games, List<Position> positions) {

        public Detail {
            games = List.copyOf(games);
            positions = List.copyOf(positions);
        }
    }

    record GameDetail(long importId, String importTitle, Game game) {}

    /** What the PGN said about a game; {@code result} is its own text, {@code *} when it gave none. */
    record Game(
            String gameId,
            String white,
            String black,
            @Nullable Integer whiteRating,
            @Nullable Integer blackRating,
            @Nullable String event,
            @Nullable String playedOn,
            String result,
            int moves) {

        public Game {
            Objects.requireNonNull(gameId);
        }
    }

    /** {@code solverMoves} is how many moves the solver plays, 0 for a position that is only shown. */
    record Position(
            int number,
            String fen,
            @Nullable String name,
            @Nullable String comment,
            int solverMoves,
            @Nullable Progress progress) {}

    enum Progress {
        SOLVED,
        SHOWN,
        SEEN
    }

    enum MoveOutcome {
        /** Right, and the solution goes on after {@code reply}. */
        CORRECT,
        SOLVED,
        WRONG,
        ILLEGAL,
        /** No such position, or its solution has no solver's move at that ply. */
        NOT_FOUND
    }

    /** {@code reply} is the solution's answer to a right move, if it has one. */
    record MoveResult(MoveOutcome outcome, @Nullable String reply) {}

    enum DeleteOutcome {
        DELETED,
        NOT_FOUND,
        /** One of its games is being analyzed; the analysis has to finish or be canceled first. */
        ANALYSIS_RUNNING
    }
}
