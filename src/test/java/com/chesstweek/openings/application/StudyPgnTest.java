package com.chesstweek.openings.application;

import java.time.Duration;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

class StudyPgnTest {

    /** Written for this test in the shape of a Lichess study export; not copied from any study. */
    static final String EXPORT = """
            [Event "London notes: Setup"]
            [Result "*"]
            [Variant "Standard"]
            [StudyName "London notes"]
            [ChapterName "Setup"]
            [ChapterURL "https://lichess.org/study/AbCd1234/Chap0001"]
            [Annotator "https://lichess.org/@/SomeAuthor"]

            { Welcome.

            [Event "not a header, inside a comment"]
            Second paragraph. } 1. d4 { Claim the centre. [%cal Gd2d4] } 1... d5 2. Bf4 $1 { The London bishop. }
            ( 2. c4 { Queen's Gambit instead } ) 2... Nf6 3. e3 *


            [Event "London notes: From a position"]
            [Result "*"]
            [Variant "From Position"]
            [FEN "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3"]
            [SetUp "1"]
            [StudyName "London notes"]
            [ChapterName "Black plays c5"]
            [ChapterURL "https://evil.example/study/AbCd1234/Chap0002"]

            3... c5 4. c3 Nc6 5. Kd3?? Qb6 *


            [Event "London notes: Chess960"]
            [Variant "Chess960"]

            1. e4 *
            """;

    @Test
    void readsChaptersWithCleanCommentsAndLegalMainLines() {
        StudyPgn.Parsed parsed = StudyPgn.parse("AbCd1234", EXPORT);

        assertThat(parsed.name()).isEqualTo("London notes");
        assertThat(parsed.author()).isEqualTo("SomeAuthor");
        assertThat(parsed.chapters()).hasSize(2);

        StudyPgn.ParsedChapter setup = parsed.chapters().get(0);
        assertThat(setup.name()).isEqualTo("Setup");
        assertThat(setup.url()).isEqualTo("https://lichess.org/study/AbCd1234/Chap0001");
        assertThat(setup.intro()).startsWith("Welcome.").contains("[Event \"not a header").endsWith("Second paragraph.");
        assertThat(setup.moves()).extracting(move -> move.san()).containsExactly("d4", "d5", "Bf4", "Nf6", "e3");
        assertThat(setup.moves().get(0).comment()).isEqualTo("Claim the centre.");
        assertThat(setup.moves().get(2).comment()).isEqualTo("The London bishop.");
        assertThat(setup.moves().get(3).comment()).isNull();
        assertThat(setup.positionKeys()).hasSize(6);
        assertThat(setup.sideLines()).singleElement().satisfies(line -> {
            assertThat(line.index()).isEqualTo(1);
            assertThat(line.parent()).isZero();
            assertThat(line.branchPly()).isEqualTo(2);
            assertThat(line.moves()).extracting(move -> move.san()).containsExactly("c4");
            assertThat(line.moves().getFirst().comment()).isEqualTo("Queen's Gambit instead");
            assertThat(line.positionKeys()).hasSize(2).first().isEqualTo(setup.positionKeys().get(2));
        });
        assertThat(parsed.sideLinesLeftOut()).isZero();

        StudyPgn.ParsedChapter fromPosition = parsed.chapters().get(1);
        assertThat(fromPosition.url()).isEqualTo("https://lichess.org/study/AbCd1234");
        assertThat(fromPosition.moves()).extracting(move -> move.san()).containsExactly("c5", "c3", "Nc6");
        assertThat(fromPosition.positionKeys().getFirst()).isEqualTo(setup.positionKeys().getLast());
    }

    @Test
    void keepsChaptersApartAfterALineCommentAndPrefersALichessUserAsAuthor() {
        StudyPgn.Parsed parsed = StudyPgn.parse("AbCd1234", """
                [ChapterName "First"]
                [Annotator "Original analysis, engine-verified"]

                1. d4 ; a line comment with a { brace
                1... d5 *

                [ChapterName "Second"]
                [Annotator "https://lichess.org/@/RealAuthor"]

                1. e4 *
                """);

        assertThat(parsed.chapters()).extracting(StudyPgn.ParsedChapter::name).containsExactly("First", "Second");
        assertThat(parsed.chapters().get(0).moves()).hasSize(2);
        assertThat(parsed.author()).isEqualTo("RealAuthor");
    }

    @Test
    void readsSideLinesInsideSideLinesFromTheMoveTheyReplace() {
        StudyPgn.ParsedChapter chapter = StudyPgn.parse("AbCd1234", """
                1. e4 e5 ( 1... c5 { The Sicilian. } 2. Nf3 ( { Or this: } 2. c3 { Alapin. } d5 ) 2... d6 { Najdorf next. } )
                ( 1... e6 ) { Back on the main line. } 2. Nf3 *
                """).chapters().getFirst();

        assertThat(chapter.moves()).extracting(move -> move.san()).containsExactly("e4", "e5", "Nf3");
        assertThat(chapter.moves().get(1).comment()).isEqualTo("Back on the main line.");
        assertThat(chapter.sideLines()).extracting(StudyPgnTest::shape).containsExactly(
                "1 from 0 after 1: c5 {The Sicilian.} Nf3 d6 {Najdorf next.}",
                "2 from 1 after 2: c3 {Or this:\n\nAlapin.} d5",
                "3 from 0 after 1: e6");
    }

    @Test
    void cutsASideLineAtItsFirstIllegalMoveAndReadsOn() {
        StudyPgn.ParsedChapter chapter = StudyPgn.parse("AbCd1234", """
                1. e4 ( 1. d4 d5 2. Kd3 ( 2. c4 ) e6 ) ( 1. Ke2 ( 1. c4 ) ) ( ( 1. b3 ) ) ( 1. Nf3 ) e5 2. Nf3 *
                """).chapters().getFirst();

        assertThat(chapter.moves()).extracting(move -> move.san()).containsExactly("e4", "e5", "Nf3");
        assertThat(chapter.sideLines()).extracting(StudyPgnTest::shape)
                .containsExactly("1 from 0 after 0: d4 d5", "2 from 0 after 0: Nf3");
    }

    @Test
    void keepsTheSideLinesBeforeABrokenMainLineMoveAndToleratesOpenBrackets() {
        StudyPgn.ParsedChapter broken = StudyPgn.parse("AbCd1234", "1. e4 ( 1. d4 ) 1... Ke4 ( 1... e5 ) *")
                .chapters().getFirst();
        assertThat(broken.sideLines()).extracting(StudyPgnTest::shape).containsExactly("1 from 0 after 0: d4");

        StudyPgn.ParsedChapter unclosed = StudyPgn.parse("AbCd1234", "1. e4 ) ( 1. d4 { Never closed. } * 1... d5")
                .chapters().getFirst();
        assertThat(unclosed.sideLines()).extracting(StudyPgnTest::shape)
                .containsExactly("1 from 0 after 0: d4 {Never closed.} d5");
    }

    @Test
    void countsTheSideLinesBeyondTheLimitOfOneStudyAcrossItsChapters() {
        String chapter = "[ChapterName \"Many\"]\n\n1. e4 " + "( 1. d4 ) ".repeat(3000) + "e5 *\n\n";
        StudyPgn.Parsed parsed = StudyPgn.parse("AbCd1234", chapter + chapter + "[ChapterName \"Last\"]\n\n1. e4 ( 1. d4 ( 1. c4 ) ) e5 *\n");

        assertThat(parsed.chapters()).extracting(kept -> kept.sideLines().size()).containsExactly(3000, 2000, 0);
        assertThat(parsed.sideLinesLeftOut()).isEqualTo(1002);
        assertThat(parsed.chapters()).allSatisfy(kept -> assertThat(kept.moves()).hasSize(2));
    }

    @Test
    void countsSideLinesNestedTooDeep() {
        String nested = "1. e4 " + "( 1. d4 ( 1. e4 ".repeat(15) + ") ) ".repeat(15) + "e5 *";
        StudyPgn.Parsed parsed = StudyPgn.parse("AbCd1234", nested);

        assertThat(parsed.chapters().getFirst().sideLines()).hasSize(StudyPgn.MAX_DEPTH);
        assertThat(parsed.sideLinesLeftOut()).isEqualTo(30 - StudyPgn.MAX_DEPTH);
        assertThat(parsed.chapters().getFirst().moves()).hasSize(2);
    }

    /** As large as a download may be; read naively, each of these takes minutes. */
    @Test
    void readsHostileTextInSeconds() {
        int size = 3 * 1024 * 1024;
        assertTimeoutPreemptively(Duration.ofSeconds(20), () -> {
            StudyPgn.parse("AbCd1234", "1. e4 " + "{a}".repeat(size / 3));
            StudyPgn.parse("AbCd1234", "1. e4 {" + "[%".repeat(size / 2) + "}");
            StudyPgn.parse("AbCd1234", "1. e4 " + "(".repeat(size));
            StudyPgn.parse("AbCd1234", "1. e4 " + "(d4".repeat(size / 3));
        });
    }

    private static String shape(StudyPgn.SideLine line) {
        return line.index() + " from " + line.parent() + " after " + line.branchPly() + ": " + line.moves().stream()
                .map(move -> move.san() + (move.comment() == null ? "" : " {" + move.comment() + "}"))
                .collect(Collectors.joining(" "));
    }

    @Test
    void neverSplitsAnEmojiWhenCuttingText() {
        String text = "a".repeat(StudyPgn.MAX_COMMENT - 2) + "\uD83D\uDC38" + "b".repeat(10);
        String cut = StudyPgn.clean(text);
        assertThat(cut).endsWith("…");
        assertThat(Character.isHighSurrogate(cut.charAt(cut.length() - 2))).isFalse();
    }

    @Test
    void boundsAndCleansCommentsAndToleratesBrokenText() {
        assertThat(StudyPgn.clean("  a\u0007b [%csl Ge4]  \n\n\n\nc  ")).isEqualTo("ab\n\nc");
        assertThat(StudyPgn.clean("x".repeat(5000))).hasSize(StudyPgn.MAX_COMMENT);
        assertThat(StudyPgn.clean(" [%cal Ga1a2] ")).isNull();

        StudyPgn.Parsed broken = StudyPgn.parse("AbCd1234", "1. e4 { never closed e5 2. Nf3");
        assertThat(broken.chapters()).singleElement().satisfies(chapter ->
                assertThat(chapter.moves()).extracting(move -> move.san()).containsExactly("e4"));
        assertThat(broken.name()).isEqualTo("Study AbCd1234");
        assertThat(StudyPgn.parse("AbCd1234", "").chapters()).isEmpty();
    }
}
