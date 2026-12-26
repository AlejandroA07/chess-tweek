package com.chesstweek.openings.api;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Public Lichess studies the owner adds by link (Stage 10 Part 4b). A study is downloaded only when
 * the owner adds or refreshes it, saved only in the local database for that account, and each
 * chapter's main line and side lines are attached to every position they pass through
 * (docs/specs/study-side-lines.md). The project ships only the links of an approved starter list,
 * never study content.
 */
public interface OpeningStudies {

    /** The most studies one account keeps. */
    int MAX_STUDIES = 40;
    /** The most chapters one study keeps, as Lichess allows. */
    int MAX_CHAPTERS = 64;
    /** The most chapters shown at one position. */
    int MAX_MATCHES = 20;
    /** The most side lines one study keeps, over three times the largest starter study's 1,552. */
    int MAX_SIDE_LINES = 5000;
    /** The most side lines of one chapter listed at one position. */
    int MAX_SIDE_MATCHES = 50;
    /** The moves of a line shown after the position. */
    int NEXT_MOVES = 6;

    /** The approved starter list, in its authored order. */
    List<StarterStudy> starterStudies();

    /** The account's studies, in the order they were added. */
    List<Study> studies(String accountId);

    /** Downloads a study and saves it, replacing an earlier copy; one request to Lichess. */
    AddResult add(String accountId, String studyId);

    /** Forgets a study and its chapters; false when the account has no such study. */
    boolean remove(String accountId, String studyId);

    /** The chapters with a main line or side line through a position; main lines come first. */
    Matches at(String accountId, ExplorerPosition position);

    /**
     * One line of a saved chapter from the chapter's start, to step through: the main line for
     * {@code line} 0, otherwise that side line with the moves that lead to it.
     */
    Optional<Chapter> chapter(String accountId, String studyId, int chapterIndex, int line);

    /** Whether text can be a Lichess study id. */
    static boolean validStudyId(String id) {
        return id != null && id.matches("[A-Za-z0-9]{8}");
    }

    /**
     * The study id in a pasted link ({@code https://lichess.org/study/ID}, optionally with a chapter)
     * or a bare id; empty for anything else.
     */
    static Optional<String> studyIdFromLink(String text) {
        if (text == null || text.length() > 200) {
            return Optional.empty();
        }
        String trimmed = text.strip();
        if (validStudyId(trimmed)) {
            return Optional.of(trimmed);
        }
        Matcher link = LINK.matcher(trimmed);
        return link.matches() ? Optional.of(link.group(1)) : Optional.empty();
    }

    Pattern LINK = Pattern.compile("(?:https?://)?(?:www\\.)?lichess\\.org/study/([A-Za-z0-9]{8})(?:/[A-Za-z0-9]{8})?/?(?:#.*)?");

    record StarterStudy(String id, String opening, String name, String author) {}

    /**
     * {@code author} is the Lichess user named as annotator, or null when the study names none.
     * {@code sideLines} is null for a study saved before side lines were kept;
     * {@code sideLinesLeftOut} counts those beyond the limit of one study.
     */
    record Study(
            String id, String name, String author, int chapters, Integer sideLines, int sideLinesLeftOut,
            Instant fetchedAt) {

        public Study {
            Objects.requireNonNull(id);
            Objects.requireNonNull(name);
            Objects.requireNonNull(fetchedAt);
        }

        public String url() {
            return "https://lichess.org/study/" + id;
        }
    }

    record AddResult(Status status, Study study, Long retryAfterSeconds) {

        public enum Status {
            ADDED,
            NOT_FOUND,
            /** The author does not allow the study to be exported. */
            NOT_SHAREABLE,
            /** The account already keeps {@link #MAX_STUDIES} studies. */
            TOO_MANY,
            /** The export holds no chapter that can be read. */
            EMPTY,
            RATE_LIMITED,
            INVALID_RESPONSE,
            UNAVAILABLE
        }

        public AddResult {
            Objects.requireNonNull(status);
            if ((status == Status.ADDED) != (study != null)) {
                throw new IllegalArgumentException("Only an added study is returned");
            }
        }

        public static AddResult failed(Status status, Long retryAfterSeconds) {
            return new AddResult(status, null, retryAfterSeconds);
        }
    }

    /** At most {@link #MAX_MATCHES} of the {@code chapterCount} chapters at a position. */
    record Matches(List<Match> chapters, int chapterCount) {

        public Matches {
            chapters = List.copyOf(chapters);
        }
    }

    /**
     * A chapter at a position. {@code main} is null when only side lines reach it. {@code sideLines}
     * holds at most {@link #MAX_SIDE_MATCHES} of the {@code sideLineCount} side lines there.
     */
    record Match(
            Study study,
            int chapterIndex,
            String chapterName,
            String chapterUrl,
            String startFen,
            LineAt main,
            List<SideLineAt> sideLines,
            int sideLineCount) {

        public Match {
            sideLines = List.copyOf(sideLines);
        }
    }

    /**
     * A line at a position. {@code ply} counts the moves from the chapter's start to reach it;
     * {@code comment} is the author's comment there (the chapter's opening comment at ply 0), if
     * any; {@code nextSan} are the line's next moves.
     */
    record LineAt(int ply, String comment, List<String> nextSan) {

        public LineAt {
            nextSan = List.copyOf(nextSan);
        }
    }

    /**
     * A side line at a position: number {@code line} of its chapter, whose own first move
     * {@code firstSan} is played after {@code branchPly} moves. Where it starts, the comment is null:
     * that position belongs to the line it leaves.
     */
    record SideLineAt(int line, int branchPly, String firstSan, LineAt at) {}

    /**
     * One line of a chapter from its start position, each move with the comment after it.
     * {@code line} is 0 for the main line; a side line's own moves begin after {@code branchPly}.
     */
    record Chapter(
            Study study,
            int chapterIndex,
            String name,
            String url,
            String startFen,
            String intro,
            int line,
            int branchPly,
            List<ChapterMove> moves) {

        public Chapter {
            moves = List.copyOf(moves);
        }
    }

    record ChapterMove(String uci, String san, String comment) {}
}
