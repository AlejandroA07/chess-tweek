package com.chesstweek.web;

import java.util.Arrays;
import java.util.List;
import java.util.function.Function;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

import com.chesstweek.shared.chess.OpeningTable;

/**
 * Chess values that several modules' responses carry, each written as its fixed JSON text, so the
 * generated frontend types are exact unions (platform upgrade Part 5.4). A module maps its own
 * value to one of these by that text, so this class depends on no feature code.
 */
public final class GameJson {

    private GameJson() {}

    /** An opening the bundled table names, and how many moves of the line reach it. */
    public record NamedOpening(int ply, String eco, String name) {

        /** The named positions among a line's, given as FEN with its start first. */
        public static List<NamedOpening> along(List<String> positions) {
            return OpeningTable.bundled().along(positions).stream()
                    .map(named -> new NamedOpening(named.ply(), named.opening().eco(), named.opening().name()))
                    .toList();
        }
    }

    /** A side of the board. */
    public enum PlayerColor {
        WHITE("white"),
        BLACK("black");

        private final String json;

        PlayerColor(String json) {
            this.json = json;
        }

        @JsonValue
        String json() {
            return json;
        }

        public static PlayerColor of(String json) {
            return find(values(), json, PlayerColor::json);
        }

        /** Null for no value, such as a drawn game's winner. */
        public static @Nullable PlayerColor ofNullable(@Nullable String json) {
            return json == null ? null : of(json);
        }
    }

    /** A game's result for the owner. */
    public enum GameOutcome {
        WIN("win"),
        DRAW("draw"),
        LOSS("loss");

        private final String json;

        GameOutcome(String json) {
            this.json = json;
        }

        @JsonValue
        String json() {
            return json;
        }

        public static GameOutcome of(String json) {
            return find(values(), json, GameOutcome::json);
        }
    }

    /** A time control, in the Lichess spelling. */
    public enum GameSpeed {
        ULTRA_BULLET("ultraBullet"),
        BULLET("bullet"),
        BLITZ("blitz"),
        RAPID("rapid"),
        CLASSICAL("classical"),
        CORRESPONDENCE("correspondence");

        private final String json;

        GameSpeed(String json) {
            this.json = json;
        }

        @JsonValue
        String json() {
            return json;
        }

        public static GameSpeed of(String json) {
            return find(values(), json, GameSpeed::json);
        }
    }

    /** The site a game was played on, the bot games played here, or the owner's imports. */
    public enum GameSite {
        LICHESS("lichess"),
        CHESSCOM("chesscom"),
        BOT("bot"),
        IMPORT("import");

        private final String json;

        GameSite(String json) {
            this.json = json;
        }

        @JsonValue
        String json() {
            return json;
        }

        public static GameSite of(String json) {
            return find(values(), json, GameSite::json);
        }
    }

    /** A value the module produced that has no constant here is a programming error. */
    private static <E extends Enum<E>> E find(E[] values, String json, Function<E, String> text) {
        return Arrays.stream(values)
                .filter(value -> text.apply(value).equals(json))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("No " + values[0].getDeclaringClass().getSimpleName()
                        + " is written as " + json));
    }
}
