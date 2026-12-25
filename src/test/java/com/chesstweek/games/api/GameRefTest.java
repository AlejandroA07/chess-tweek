package com.chesstweek.games.api;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GameRefTest {

    @Test
    void parsesEachSourceWithItsOwnIdFormat() {
        assertThat(GameRef.parse("lichess", "ye7Uy9js"))
                .contains(new GameRef(GameRef.Source.LICHESS, "ye7Uy9js"));
        assertThat(GameRef.parse("chesscom", "128564733217"))
                .contains(new GameRef(GameRef.Source.CHESSCOM, "128564733217"));
        assertThat(GameRef.parse("chesscom", "7")).isPresent();
        assertThat(GameRef.parse("bot", "a1b2c3d4e5f6g7h8"))
                .contains(new GameRef(GameRef.Source.BOT, "a1b2c3d4e5f6g7h8"));
    }

    @Test
    void rejectsUnknownSourcesAndIdsOutsideTheSourceFormat() {
        assertThat(GameRef.parse("chess.com", "128564733217")).isEmpty();
        assertThat(GameRef.parse("LICHESS", "ye7Uy9js")).isEmpty();
        assertThat(GameRef.parse(null, "ye7Uy9js")).isEmpty();
        assertThat(GameRef.parse("lichess", null)).isEmpty();
        assertThat(GameRef.parse("lichess", "short")).isEmpty();
        assertThat(GameRef.parse("lichess", "abcd1234' OR '1'='1")).isEmpty();
        assertThat(GameRef.parse("lichess", "a".repeat(33))).isEmpty();
        assertThat(GameRef.parse("chesscom", "ye7Uy9js")).isEmpty();
        assertThat(GameRef.parse("chesscom", "")).isEmpty();
        assertThat(GameRef.parse("chesscom", "1".repeat(21))).isEmpty();
        assertThat(GameRef.parse("chesscom", "-12345")).isEmpty();
        assertThat(GameRef.parse("bot", "a1b2c3d4")).isEmpty();
        assertThat(GameRef.parse("bot", "A1B2C3D4E5F6G7H8")).isEmpty();
    }

    @Test
    void refusesToBuildAnInvalidReference() {
        assertThatThrownBy(() -> GameRef.lichess("bad id"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GameRef(GameRef.Source.CHESSCOM, "abc"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GameRef(null, "ye7Uy9js"))
                .isInstanceOf(NullPointerException.class);
    }
}
