package com.chesstweek.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class GameJsonTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void writesEachValueAsItsFixedText() {
        assertThat(JSON.writeValueAsString(List.of(
                GameJson.PlayerColor.WHITE,
                GameJson.GameOutcome.LOSS,
                GameJson.GameSpeed.ULTRA_BULLET,
                GameJson.GameSite.CHESSCOM)))
                .isEqualTo("[\"white\",\"loss\",\"ultraBullet\",\"chesscom\"]");
    }

    @Test
    void readsAModulesValueByItsText() {
        assertThat(GameJson.PlayerColor.of("black")).isEqualTo(GameJson.PlayerColor.BLACK);
        assertThat(GameJson.PlayerColor.ofNullable(null)).isNull();
        assertThat(GameJson.GameSpeed.of("correspondence")).isEqualTo(GameJson.GameSpeed.CORRESPONDENCE);
        assertThat(GameJson.GameOutcome.of("draw")).isEqualTo(GameJson.GameOutcome.DRAW);
        assertThat(GameJson.GameSite.of("lichess")).isEqualTo(GameJson.GameSite.LICHESS);
    }

    @Test
    void refusesTextWithNoValue() {
        assertThatThrownBy(() -> GameJson.PlayerColor.of("WHITE")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> GameJson.GameSpeed.of("ULTRA_BULLET")).isInstanceOf(IllegalArgumentException.class);
    }
}
