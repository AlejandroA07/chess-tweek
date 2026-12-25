package com.chesstweek.practice.application;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import com.chesstweek.practice.api.Imports;
import com.chesstweek.practice.api.Imports.SkipReason;
import com.chesstweek.practice.api.Imports.Skipped;

import static org.assertj.core.api.Assertions.assertThat;

/** What pasted text becomes: games, positions, or a reason for each part that cannot be read. */
class ImportTextTest {

    private static final String BACK_RANK = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";

    @Test
    void aGameFromTheUsualStartIsAGameWithWhatItsHeadersSay() {
        var content = ImportText.read("""
                [Event "Casual Game"]
                [Date "1851.06.21"]
                [White "Anderssen, Adolf"]
                [Black "Kieseritzky, Lionel"]
                [Result "1-0"]
                [WhiteElo "2600"]
                [BlackElo "?"]

                1. e4 e5 2. f4 {the gambit} exf4 (2... d5 3. exd5) 3.Bc4 Qh4+?! $6 +/- 4. Kf1 b5 1-0
                """);

        assertThat(content.positions()).isEmpty();
        assertThat(content.skipped()).isEmpty();
        assertThat(content.games()).containsExactly(new ImportText.Game(
                "Anderssen, Adolf", "Kieseritzky, Lionel", 2600, null, "Casual Game", "1851.06.21", "1-0",
                List.of("e4", "e5", "f4", "exf4", "Bc4", "Qh4+", "Kf1", "b5")));
    }

    @Test
    void missingHeadersGetPlainNamesAndGamesMayFollowEachOtherWithoutAny() {
        var content = ImportText.read("1. e4 e5 1/2-1/2 1. d4 d5 0-1\n1. c4 *");

        assertThat(content.games()).extracting(ImportText.Game::white).containsOnly("White");
        assertThat(content.games()).extracting(ImportText.Game::result).containsExactly("1/2-1/2", "0-1", "*");
        assertThat(content.games()).extracting(ImportText.Game::movesSan)
                .containsExactly(List.of("e4", "e5"), List.of("d4", "d5"), List.of("c4"));
        var unknown = ImportText.read("[White \"?\"]\n[Date \"1851.??.??\"]\n\n1. e4 *").games().getFirst();
        assertThat(unknown.white()).isEqualTo("White");
        assertThat(unknown.playedOn()).isEqualTo("1851");
    }

    @Test
    void anExerciseIsAPositionWithItsMovesAsTheSolution() {
        var content = ImportText.read("""
                [Event "Chapter 1"]
                [White "Exercise 12"]
                [SetUp "1"]
                [FEN "%s"]

                {White to play and win} 1. Rd8# {A back-rank mate.} *

                [Event "Chapter 2"]
                [FEN "%s"]

                *
                """.formatted(BACK_RANK, BACK_RANK));

        assertThat(content.games()).isEmpty();
        assertThat(content.positions()).containsExactly(
                new ImportText.Position(BACK_RANK, List.of("d1d8"), "Exercise 12", "White to play and win"),
                new ImportText.Position(BACK_RANK, List.of(), "Chapter 2", null));
    }

    @Test
    void eachFenLineIsAPositionThatIsOnlyShown() {
        var content = ImportText.read("\uFEFF" + BACK_RANK + "\r\n\r\n  6k1/5ppp/8/8/8/8/5PPP/3R2K1   b - -\r\n");

        assertThat(content.positions()).extracting(ImportText.Position::fen)
                .containsExactly(BACK_RANK, "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1");
        assertThat(content.positions()).allMatch(position -> position.solution().isEmpty());
    }

    @Test
    void positionsKeepTheOrderTheyWerePastedIn() {
        String exercise = "[White \"Exercise\"]\n[FEN \"" + BACK_RANK + "\"]\n\n1. Rd8# *\n\n";
        String fen = "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1";

        assertThat(ImportText.read(exercise + fen + "\n" + exercise).positions())
                .extracting(ImportText.Position::fen).containsExactly(BACK_RANK, fen, BACK_RANK);
    }

    @Test
    void aFenInsideACommentStaysANote() {
        var content = ImportText.read("1. e4 {compare\n" + BACK_RANK + "\nfrom chapter 1} e5 *");

        assertThat(content.positions()).isEmpty();
        assertThat(content.games()).extracting(ImportText.Game::movesSan).containsExactly(List.of("e4", "e5"));
    }

    @Test
    void whatCannotBeReadIsReportedAndCostsTheRestNothing() {
        var content = ImportText.read("""
                8/8/8/8/8/8/8/8 w - - 0 1

                [White "A"]
                [Black "B"]

                1. e4 e5 2. Ke3 Nc6 *

                [Variant "Chess960"]
                1. e4 *

                [White "Bad start"]
                [FEN "not a position"]
                1. e4 *

                [White "Empty"]
                [Result "*"]

                *

                [White "Fine"]
                1. e4 *
                """);

        assertThat(content.games()).extracting(ImportText.Game::white).containsExactly("Fine");
        assertThat(content.skipped()).containsExactly(
                new Skipped(1, "Position", SkipReason.UNREADABLE_POSITION, "8/8/8/8/8/8/8/8 w - - 0 1"),
                new Skipped(2, "A – B", SkipReason.ILLEGAL_MOVE, "Ke3"),
                new Skipped(3, "Game without headers", SkipReason.OTHER_VARIANT, "Chess960"),
                new Skipped(4, "Bad start", SkipReason.UNREADABLE_POSITION, "not a position"),
                new Skipped(5, "Empty", SkipReason.NO_MOVES, null));
        assertThat(ImportText.read("just some words").skipped())
                .extracting(Skipped::reason).containsExactly(SkipReason.ILLEGAL_MOVE);
    }

    @Test
    void whatFollowsAResultIsReadOrReported() {
        var content = ImportText.read("1. e4 * * 1. d4 * 1. Ke2 *\n\n[FEN \"" + BACK_RANK + "\"]\n\n1. Rd8# 1-0 1. c4 *");

        assertThat(content.games()).extracting(ImportText.Game::movesSan)
                .containsExactly(List.of("e4"), List.of("d4"), List.of("c4"));
        assertThat(content.positions()).hasSize(1);
        assertThat(content.skipped()).extracting(Skipped::detail).containsExactly("Ke2");
    }

    /** At this length, work that grows with the square of the text would take minutes. */
    @Test
    @Timeout(20)
    void aHostileTextOfFullLengthIsReadQuickly() {
        String start = "[FEN \"" + BACK_RANK + "\"]\n\n";
        for (String part : List.of("{a}", "{[%", "[%", "* ", "(", "\n", "x\n", "Nf3 Nf6 Ng1 Ng8 ")) {
            ImportText.read(start + part.repeat(Imports.MAX_TEXT / part.length()));
        }
        ImportText.read(start + "{" + "[%".repeat(Imports.MAX_TEXT / 2) + "} 1. Rd8# *");
        ImportText.read("\n".repeat(Imports.MAX_TEXT / 2) + "[a \"b\"]\n".repeat(Imports.MAX_TEXT / 16));
    }

    @Test
    void namesAndCommentsLoseControlCharactersAndAreCut() {
        var content = ImportText.read("[White \"Bad\u0007Name " + "x".repeat(200) + "\"]\n[Black \"B\"]\n\n1. e4 *");

        String white = content.games().getFirst().white();
        assertThat(white).startsWith("BadName x").hasSizeLessThanOrEqualTo(64);
    }

    @Test
    void aGameLongerThanAStoredGameMayBeIsSkipped() {
        String shuffle = "Nf3 Nf6 Ng1 Ng8 ".repeat(ImportText.MAX_PLIES / 4);

        assertThat(ImportText.read(shuffle + "*").games()).hasSize(1);
        assertThat(ImportText.read(shuffle + "e4 *").skipped())
                .extracting(Skipped::reason).containsExactly(SkipReason.TOO_LONG);
    }

    @Test
    void readingStopsOnceTheTextHoldsMoreThanAnImportMay() {
        String line = BACK_RANK + "\n";

        assertThat(ImportText.read(line.repeat(Imports.MAX_ENTRIES)).tooMany()).isFalse();
        assertThat(ImportText.read(line.repeat(Imports.MAX_ENTRIES + 1)).tooMany()).isTrue();
        assertThat(ImportText.read("1. e4 * ".repeat(Imports.MAX_ENTRIES + 1)).tooMany()).isTrue();
    }
}
