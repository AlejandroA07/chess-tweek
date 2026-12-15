package com.chesstweek.practice.application;

import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.practice.api.ThinkingGuideLines.Card;
import com.chesstweek.practice.api.ThinkingGuideLines.Side;
import com.chesstweek.practice.api.ThinkingGuideLines;

import static org.assertj.core.api.Assertions.assertThat;

class ThinkingGuideLinesPersistenceTest {

    /** 1.Nf3 Nf6 2.g3 g6 3.Bg2 Bg7 4.O-O: White castles on the owner's fourth move. */
    private static final List<String> WHITE_CASTLES = List.of("g1f3", "g8f6", "g2g3", "g7g6", "f1g2", "f8g7", "e1g1");
    /** Black castles: 1.e4 c6 2.Nf3 Nf6 3.Nc3 g6 4.d4 Bg7 5.Be2 O-O. */
    private static final List<String> BLACK_CASTLES = List.of(
            "e2e4", "c7c6", "g1f3", "g8f6", "b1c3", "g7g6", "d2d4", "f8g7", "f1e2", "e8g8");
    /** After White castled: Black, then White, five times. */
    private static final List<String> FIVE_MORE = List.of(
            "d7d6", "d2d4", "e8g8", "c2c4", "b8c6", "b1c3", "e7e5", "d4d5", "c6e7", "e2e4");

    @Test
    void keepsAnOpeningReadinessLineAndContinuesItInTheNextCard(@TempDir Path directory) {
        Path database = directory.resolve("runtime/chess-tweek.db");
        long openingId;
        try (var application = start(database)) {
            var lines = application.getBean(ThinkingGuideLines.class);

            var kept = (ThinkingGuideLines.Kept) lines.keep("owner", Card.OPENING_READINESS, Side.WHITE, null, WHITE_CASTLES);
            openingId = kept.line().id();
            assertThat(kept.line().moves().getLast().san()).isEqualTo("O-O");
            // Each move carries the position after it, ending where the next card starts.
            assertThat(kept.line().moves().getLast().position()).isEqualTo(kept.line().end());
            assertThat(kept.line().cardStartPly()).isZero();
            // Keeping the same line again keeps it once.
            var again = (ThinkingGuideLines.Kept) lines.keep("owner", Card.OPENING_READINESS, Side.WHITE, null, WHITE_CASTLES);
            assertThat(again.line().id()).isEqualTo(openingId);

            var middlegame = (ThinkingGuideLines.Kept) lines.keep(
                    "owner", Card.ACTIVE_MIDDLEGAME, Side.BLACK, openingId, FIVE_MORE);
            // The next card keeps the side of the line it continues and the whole game.
            assertThat(middlegame.line().side()).isEqualTo(Side.WHITE);
            assertThat(middlegame.line().moves()).hasSize(WHITE_CASTLES.size() + FIVE_MORE.size());
            assertThat(middlegame.line().cardStartPly()).isEqualTo(WHITE_CASTLES.size());
        }
        try (var restarted = start(database)) {
            var lines = restarted.getBean(ThinkingGuideLines.class);
            assertThat(lines.lines("owner", Card.OPENING_READINESS)).extracting(ThinkingGuideLines.KeptLine::id)
                    .containsExactly(openingId);
            assertThat(lines.counts("owner")).containsEntry(Card.OPENING_READINESS, 1)
                    .containsEntry(Card.ACTIVE_MIDDLEGAME, 1).containsEntry(Card.CALCULATION_AND_PLANS, 0);
            // Another account sees nothing and cannot continue or remove the owner's line.
            assertThat(lines.lines("someone-else", Card.OPENING_READINESS)).isEmpty();
            assertThat(lines.keep("someone-else", Card.ACTIVE_MIDDLEGAME, null, openingId, FIVE_MORE))
                    .isInstanceOf(ThinkingGuideLines.FromNotFound.class);
            assertThat(lines.remove("someone-else", openingId)).isFalse();

            assertThat(lines.remove("owner", openingId)).isTrue();
            assertThat(lines.lines("owner", Card.OPENING_READINESS)).isEmpty();
            assertThat(lines.remove("owner", openingId)).isFalse();
        }
    }

    @Test
    void keepsOnlyLinesThatEndedByTheirCardsRule(@TempDir Path directory) {
        try (var application = start(directory.resolve("runtime/chess-tweek.db"))) {
            var lines = application.getBean(ThinkingGuideLines.class);

            assertThat(lines.keep("owner", Card.OPENING_READINESS, Side.BLACK, null, BLACK_CASTLES))
                    .isInstanceOf(ThinkingGuideLines.Kept.class);
            // Not castled yet, ending on Stockfish's move, or played for the wrong side.
            assertThat(lines.keep("owner", Card.OPENING_READINESS, Side.WHITE, null, WHITE_CASTLES.subList(0, 5)))
                    .isInstanceOf(ThinkingGuideLines.NotEnded.class);
            assertThat(lines.keep("owner", Card.OPENING_READINESS, Side.BLACK, null, WHITE_CASTLES))
                    .isInstanceOf(ThinkingGuideLines.NotEnded.class);
            // An illegal move.
            assertThat(lines.keep("owner", Card.OPENING_READINESS, Side.WHITE, null, List.of("e2e5")))
                    .isInstanceOf(ThinkingGuideLines.NotEnded.class);
            // Castling after the tenth owner move is too late.
            List<String> slow = List.of(
                    "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6",
                    "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "g2g3", "g7g6",
                    "f1g2", "f8g7", "e1g1");
            assertThat(lines.keep("owner", Card.OPENING_READINESS, Side.WHITE, null, slow))
                    .isInstanceOf(ThinkingGuideLines.NotEnded.class);

            long opening = ((ThinkingGuideLines.Kept) lines.keep(
                    "owner", Card.OPENING_READINESS, Side.WHITE, null, WHITE_CASTLES)).line().id();
            // Active Middlegame Play needs exactly five owner moves, and continues only an Opening Readiness line.
            assertThat(lines.keep("owner", Card.ACTIVE_MIDDLEGAME, null, opening, FIVE_MORE.subList(0, 8)))
                    .isInstanceOf(ThinkingGuideLines.NotEnded.class);
            assertThat(lines.keep("owner", Card.CALCULATION_AND_PLANS, null, opening, FIVE_MORE))
                    .isInstanceOf(ThinkingGuideLines.FromNotFound.class);
            assertThat(lines.keep("owner", Card.ACTIVE_MIDDLEGAME, null, 999L, FIVE_MORE))
                    .isInstanceOf(ThinkingGuideLines.FromNotFound.class);
            assertThat(lines.lines("owner", Card.ACTIVE_MIDDLEGAME)).isEmpty();
        }
    }

    private static ConfigurableApplicationContext start(Path database) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(database), "--logging.level.root=OFF");
    }
}
