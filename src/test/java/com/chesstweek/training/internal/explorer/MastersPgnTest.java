package com.chesstweek.training.internal.explorer;

import org.junit.jupiter.api.Test;

import com.chesstweek.training.OpeningExplorer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MastersPgnTest {

    private static final String GAME = """
            [Event "Tata Steel Masters"]
            [Site "Wijk aan Zee NED"]
            [Date "2023.01.15"]
            [White "Carlsen, Magnus"]
            [Black "Giri, Anish"]
            [Result "1/2-1/2"]
            [WhiteElo "2859"]
            [BlackElo "2764"]
            [WhiteTitle "GM"]

            1. d4 d5 2. Bf4 {London} Nf6 3. e3 (3. Nf3 c5 (3... e6)) c5 $1 4. c3 Nc6
            5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 O-O 8. Bd3 1/2-1/2
            """;

    @Test
    void readsTheMainLineAndBoundedHeaders() {
        OpeningExplorer.MastersGame game = MastersPgn.parse("AbCd1234", GAME);

        assertThat(game.id()).isEqualTo("AbCd1234");
        assertThat(game.white()).isEqualTo(new OpeningExplorer.Player("Carlsen, Magnus", 2859, "GM"));
        assertThat(game.black()).isEqualTo(new OpeningExplorer.Player("Giri, Anish", 2764, null));
        assertThat(game.result()).isEqualTo("1/2-1/2");
        assertThat(game.year()).isEqualTo(2023);
        assertThat(game.event()).isEqualTo("Tata Steel Masters");
        assertThat(game.movesUci()).containsExactly(
                "d2d4", "d7d5", "c1f4", "g8f6", "e2e3", "c7c5", "c2c3", "b8c6",
                "b1d2", "e7e6", "g1f3", "f8d6", "f4g3", "e8g8", "f1d3");
    }

    @Test
    void readsMovesWrittenWithoutSpacesAfterNumbersAndUnknownHeaders() {
        OpeningExplorer.MastersGame game = MastersPgn.parse("AbCd1234", """
                [White "?"]
                [Date "????.??.??"]
                [WhiteElo "0"]

                1.e4 c6 2.d4 d5 3.e5!? Bf5 *
                """);

        assertThat(game.white().name()).isEqualTo("?");
        assertThat(game.white().rating()).isNull();
        assertThat(game.year()).isNull();
        assertThat(game.result()).isEqualTo("*");
        assertThat(game.movesUci()).hasSize(6);
    }

    @Test
    void rejectsAnythingThatIsNotOneLegalStandardGame() {
        String[] invalid = {
            "",
            "[White \"A\"]\n\n1. e4 e5 2. Ke3 1-0",
            "[White \"A\"]\n[White \"B\"]\n\n1. e4 1-0",
            "[White \"A\" extra]\n\n1. e4 1-0",
            "[FEN \"8/8/8/8/8/8/8/K6k w - - 0 1\"]\n[SetUp \"1\"]\n\n1. Kb1 *",
            "[Variant \"Chess960\"]\n\n1. e4 *",
            "[Result \"2-0\"]\n\n1. e4 *",
            "1. e4 {unclosed e5 *",
            "1. e4 (1. d4 e5 *",
            "1. e4 <script> *",
        };
        for (String pgn : invalid) {
            assertThatThrownBy(() -> MastersPgn.parse("AbCd1234", pgn))
                    .as(pgn)
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void rejectsGamesLongerThanTheLimit() {
        String moves = "Nf3 Nf6 Ng1 Ng8 ".repeat(151);
        assertThat(MastersPgn.sanTokens("Nf3 Nf6 Ng1 Ng8 ".repeat(150))).hasSize(600);
        assertThatThrownBy(() -> MastersPgn.sanTokens(moves)).isInstanceOf(IllegalArgumentException.class);
    }
}
