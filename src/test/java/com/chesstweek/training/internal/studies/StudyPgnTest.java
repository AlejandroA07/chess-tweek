package com.chesstweek.training.internal.studies;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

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
