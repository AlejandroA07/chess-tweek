package com.chesstweek.openings.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * Opening repertoires (Stage 11): named sets of prepared moves for one colour from a start
 * position. In a position where the repertoire's colour is to move it holds one move; where the
 * other side is to move, any number of replies. The owner plays the moves on the board and saves
 * them (docs/specs/my-repertoires.md). Moves are kept per position, so a
 * different move order into a prepared position meets the same moves (a transposition). Notes are
 * the shared per-position {@link OpeningNotes}.
 *
 * <p>Coverage follows the owner's rule (2026-12-05): from Lichess Rapid games rated 1600–1999, a
 * line is covered once it reaches a position played fewer times than the repertoire's target; a
 * gap is a position at or above the target where the owner has no prepared move, or an opponent
 * reply at or above the target with no prepared answer.
 */
public interface Repertoires {

    int MAX_REPERTOIRES = 50;
    int MAX_MOVES = 5_000;
    /** As long as the longest opening name, since a repertoire is named after its opening. */
    int MAX_NAME_LENGTH = 160;
    int MAX_SUBNAME_LENGTH = 80;
    int MAX_START_MOVES = 40;
    long DEFAULT_TARGET = 1_000;
    long MAX_TARGET = 100_000_000;
    /** The Lichess games coverage counts: Rapid, rated 1600–1999 (owner decision, 2026-12-05). */
    Set<OpeningExplorer.Speed> COVERAGE_SPEEDS = Set.of(OpeningExplorer.Speed.RAPID);
    Set<OpeningExplorer.RatingGroup> COVERAGE_RATINGS =
            Set.of(OpeningExplorer.RatingGroup.R1600, OpeningExplorer.RatingGroup.R1800);

    /** Every repertoire of the account; there are none until the owner makes one. */
    List<Summary> list(String accountId);

    Optional<Detail> detail(String accountId, long id);

    /**
     * Creates a repertoire that holds one line; {@code startUci} are the moves from the standard
     * start to its start, and {@code line} the moves from there, both sides' and possibly none.
     */
    Detail create(String accountId, Title title, Color color, List<String> startUci, List<String> line);

    Detail update(String accountId, long id, Title title, long coverageTarget);

    /**
     * Saves the moves of a line from the repertoire's start; those it already holds stay as they
     * are. The owner's colour has one move per position: another one is refused as
     * {@code MOVE_CONFLICT}, or with {@code replace} takes the saved one's place, and the moves only
     * the saved one led to go.
     */
    Detail addLine(String accountId, long id, List<String> line, boolean replace);

    /** Deletes the last move of a line from the repertoire's start, and the moves only it led to. */
    Detail removeMove(String accountId, long id, List<String> line);

    void delete(String accountId, long id);

    /** The repertoire as one PGN game with side lines, its notes as comments. */
    Optional<String> exportPgn(String accountId, long id);

    /** Coverage and gaps, asking the Lichess explorer with the owner's token where not cached. */
    Coverage coverage(String accountId, long id, String accessToken);

    /** Whether text can be a repertoire name. */
    static boolean validName(String name) {
        return name != null
                && !name.isBlank()
                && name.strip().length() <= MAX_NAME_LENGTH
                && name.codePoints().noneMatch(Character::isISOControl);
    }

    /** A repertoire's name, the owner's own subname, and a note; the last two may be empty. */
    record Title(String name, String subname, String note) {

        public Title {
            if (!validName(name) || !validSubname(subname) || !OpeningNotes.validText(note)) {
                throw new IllegalArgumentException("Invalid repertoire title");
            }
            name = name.strip();
            subname = subname.strip();
            note = note.strip();
        }
    }

    /** Whether text can be a subname; empty means none. */
    static boolean validSubname(String subname) {
        return subname != null
                && subname.strip().length() <= MAX_SUBNAME_LENGTH
                && subname.codePoints().noneMatch(Character::isISOControl);
    }

    /** A repertoire's name in one line, with its subname. */
    static String label(String name, String subname) {
        return subname.isEmpty() ? name : name + " (" + subname + ")";
    }

    enum Color {
        WHITE,
        BLACK;

        public String value() {
            return this == WHITE ? "white" : "black";
        }

        public static Optional<Color> fromValue(String value) {
            if ("white".equals(value)) {
                return Optional.of(WHITE);
            }
            if ("black".equals(value)) {
                return Optional.of(BLACK);
            }
            return Optional.empty();
        }
    }

    record Summary(
            long id,
            String name,
            String subname,
            String note,
            Color color,
            List<String> startSan,
            int moveCount,
            long coverageTarget,
            Instant updatedAt) {

        public Summary {
            Objects.requireNonNull(name);
            Objects.requireNonNull(color);
            Objects.requireNonNull(subname);
            Objects.requireNonNull(note);
            startSan = List.copyOf(startSan);
        }

        public String label() {
            return Repertoires.label(name, subname);
        }
    }

    /** A prepared move; {@code ownerMove} when the repertoire's colour plays it. */
    record Move(String fromFen, String uci, String san, String toFen, boolean ownerMove) {

        public Move {
            Objects.requireNonNull(fromFen);
            Objects.requireNonNull(uci);
            Objects.requireNonNull(san);
            Objects.requireNonNull(toFen);
        }
    }

    /** A repertoire with its start position and every move reachable from it, main lines first. */
    record Detail(Summary summary, String startFen, List<String> startUci, List<Move> moves) {

        public Detail {
            Objects.requireNonNull(summary);
            Objects.requireNonNull(startFen);
            startUci = List.copyOf(startUci);
            moves = List.copyOf(moves);
        }
    }

    enum GapKind {
        /** The owner is to move and has no prepared move. */
        OWN_MOVE,
        /** A common opponent reply has no prepared answer. */
        REPLY,
        /**
         * The explorer lists only its most played replies, and the replies it leaves out were played
         * in at least the target's games together; {@link Gap#games()} is their total.
         */
        UNLISTED
    }

    /**
     * A gap. {@code path} is the moves (UCI) from the repertoire's start to {@code fen}, and
     * {@code afterSan} the last of them in SAN, null at the start, so a gap can be named by the move
     * it comes after ("after 2. Bf4") rather than by a count of half-moves (docs/specs/move-counts.md); a reply gap
     * also names the reply, which is not yet in the repertoire. Replies from different positions
     * that reach the same position are one gap, with their games added up: preparing one answers
     * all of them.
     */
    record Gap(GapKind kind, List<String> path, String fen, String afterSan, String uci, String san, long games) {

        public Gap {
            Objects.requireNonNull(kind);
            path = List.copyOf(path);
            Objects.requireNonNull(fen);
        }
    }

    enum CoverageStop {
        /** Every position was checked. */
        COMPLETE,
        /** Lichess asked to slow down; {@link Coverage#retryAfterSeconds()} says for how long. */
        RATE_LIMITED,
        /** Lichess could not be reached or refused the request. */
        UNAVAILABLE,
        /** The check ran out of time or positions; checking again continues from the saved answers. */
        UNFINISHED
    }

    /**
     * Coverage of a repertoire. {@code coveredPercent} is the share of the start position's games
     * that end in covered lines. When the check stopped early ({@code stop} is not
     * {@link CoverageStop#COMPLETE}), only the gaps found so far are subtracted, so it is an upper
     * bound: the real share is at most this.
     */
    record Coverage(
            long target,
            long startGames,
            int coveredPercent,
            CoverageStop stop,
            Long retryAfterSeconds,
            int checkedPositions,
            List<Gap> gaps) {

        public Coverage {
            Objects.requireNonNull(stop);
            gaps = List.copyOf(gaps);
        }
    }

    /** A request the repertoire rules refuse; the controller names the reason to the page. */
    final class RepertoireException extends RuntimeException {
        private static final long serialVersionUID = 1L;


        public enum Reason {
            NOT_FOUND,
            NAME_TAKEN,
            TOO_MANY_REPERTOIRES,
            TOO_MANY_MOVES,
            /** The owner's colour already has another move at a position of the line. */
            MOVE_CONFLICT,
            ILLEGAL_MOVE
        }

        private final Reason reason;

        public RepertoireException(Reason reason) {
            super(reason.name());
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }
}
