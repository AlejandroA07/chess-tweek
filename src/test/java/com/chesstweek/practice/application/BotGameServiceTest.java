package com.chesstweek.practice.application;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Random;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.games.api.BotGameArchive;
import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameCatalog;
import com.chesstweek.games.api.GameCatalogQuery;
import com.chesstweek.games.api.GameRatingContext;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.api.BotGames.Ending;
import com.chesstweek.practice.api.BotGames.Game;
import com.chesstweek.practice.api.BotGames.Opening;
import com.chesstweek.practice.api.BotGames.Outcome;
import com.chesstweek.practice.api.BotGames.Result;
import com.chesstweek.practice.api.BotGames.Side;
import com.chesstweek.practice.api.BotGames.StartOutcome;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The rules of a bot game over the real database, with a clock the test moves. */
class BotGameServiceTest {

    private static final String OWNER = "owner-id";
    private static final Opening LONDON = new Opening(null, "London System");
    private static final Opening CARO_KANN = new Opening(null, "Caro-Kann Defense");
    /** The fool's mate: Black mates on move 2. */
    private static final List<String> FOOLS_MATE = List.of("f2f3", "e7e5", "g2g4", "d8h4");

    @TempDir
    Path directory;

    private final TestClock clock = new TestClock();

    @Test
    void aWonGameIsStoredInGamesAndCounts() {
        try (var application = start()) {
            BotGames games = games(application);
            // The bot plays the London as White, so the owner is Black.
            Game game = games.start(OWNER, 1200, 10, true, Side.WHITE, List.of(LONDON), false).game();
            assertThat(game.ownerSide()).isEqualTo(Side.BLACK);
            assertThat(game.ownerToMove()).isFalse();
            assertThat(game.ownerMs()).isEqualTo(600_000);

            Game finished = play(games, game, FOOLS_MATE);

            assertThat(finished.ending()).isEqualTo(Ending.CHECKMATE);
            assertThat(finished.result()).isEqualTo(Result.WIN);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1200, 1, 0, 0, 1, 1, false));

            CatalogGame stored = application.getBean(GameCatalog.class)
                    .games(OWNER, query(GameRef.Source.BOT)).games().getFirst();
            assertThat(stored.ref()).isEqualTo(finished.stored());
            assertThat(stored.ownerResult()).isEqualTo(CatalogGame.Result.WIN);
            assertThat(stored.ownerColor()).isEqualTo(CatalogGame.Color.BLACK);
            assertThat(stored.status()).isEqualTo(CatalogGame.Status.MATE);
            assertThat(stored.opponent()).isEqualTo(new CatalogGame.Opponent(
                    CatalogGame.OpponentKind.USER, "stockfish", "Stockfish", 1200, "BOT", null));
            assertThat(stored.speed()).isEqualTo(CatalogGame.Speed.RAPID);
            assertThat(stored.rated()).isTrue();
            assertThat(stored.ownerRating()).isNull();
            assertThat(stored.opening().name()).isEqualTo("Barnes Opening: Fool's Mate");
            // It opens in the game view like any other game.
            GameReviews.GameReview review = application.getBean(GameReviews.class)
                    .review(OWNER, stored.ref(), null).orElseThrow();
            assertThat(review.plies()).extracting(GameReviews.Ply::uci).containsExactlyElementsOf(FOOLS_MATE);
        }
    }

    /** Two reads at once would otherwise each hold one of the two connections and wait for the other. */
    @Test
    void readingAGameNeedsOnlyOneDatabaseConnection() throws SQLException {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = games.start(OWNER, 1200, 10, true, Side.WHITE, List.of(LONDON), false).game();

            try (Connection held = application.getBean(DataSource.class).getConnection()) {
                assertThat(held.isClosed()).isFalse();
                assertThat(games.latest(OWNER).orElseThrow().openings()).hasSize(1);
                assertThat(games.game(OWNER, game.id()).orElseThrow().openings()).hasSize(1);
            }
        }
    }

    @Test
    void botGamesCountInNoRatingAndNotInTheCatalog() {
        try (var application = start()) {
            BotGames games = games(application);
            play(games, games.start(OWNER, 1200, 10, true, Side.WHITE, List.of(LONDON), false).game(), FOOLS_MATE);

            for (GameRef.Source site : List.of(GameRef.Source.LICHESS, GameRef.Source.CHESSCOM)) {
                var context = application.getBean(GameRatingContext.class).ratingContext(OWNER, site);
                assertThat(context.histories()).allMatch(history -> history.gamesCounted() == 0);
                assertThat(context.botRecord().total().games()).isZero();
                assertThat(application.getBean(GameCatalog.class).games(OWNER, query(site)).total()).isZero();
            }
        }
    }

    @Test
    void fiveWinsInARowBeatARatingForGoodAndEachRatingKeepsItsOwnStreak() {
        try (var application = start()) {
            BotGames games = games(application);
            for (int win = 0; win < 4; win++) {
                play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), FOOLS_MATE);
            }
            // A resignation is a loss and starts the count again.
            Game resigned = play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), List.of("d2d4", "g8f6"));
            assertThat(games.resign(OWNER, resigned.id())).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, resigned.id()).orElseThrow().result()).isEqualTo(Result.LOSS);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 4, 0, 1, 0, 4, false));

            for (int win = 0; win < 5; win++) {
                play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), FOOLS_MATE);
            }
            play(games, games.start(OWNER, 1450, 10, true, Side.WHITE, List.of(LONDON), false).game(), FOOLS_MATE);
            // Beating 1500 does not mark 1450.
            assertThat(games.records(OWNER)).containsExactly(
                    new BotGames.RatingRecord(1450, 1, 0, 0, 1, 1, false),
                    new BotGames.RatingRecord(1500, 9, 0, 1, 5, 5, true));

            // As White the owner is mated: a loss resets the streak, and the rating stays beaten.
            play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(CARO_KANN), false).game(), FOOLS_MATE);
            assertThat(games.records(OWNER)).last().isEqualTo(new BotGames.RatingRecord(1500, 9, 0, 2, 0, 5, true));
            assertThat(games.records("other-id")).isEmpty();
        }
    }

    @Test
    void theOwnersClockRunsOnlyOnTheirTurnAfterTheirFirstMoveAndOnTheServer() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = games.start(OWNER, 1500, 3, true, Side.WHITE, List.of(CARO_KANN), false).game();
            assertThat(game.ownerSide()).isEqualTo(Side.WHITE);
            clock.advance(3_600_000);
            assertThat(games.game(OWNER, game.id()).orElseThrow().ownerMs()).isEqualTo(180_000);

            games.move(OWNER, game.id(), 0, "e2e4");
            clock.advance(20_000);
            reply(games, game.id(), 1, "c7c6");
            Game afterReply = games.game(OWNER, game.id()).orElseThrow();
            // The wait for the bot cost the owner nothing.
            assertThat(afterReply.ownerMs()).isEqualTo(180_000);
            assertThat(afterReply.moves()).containsExactly("e2e4", "c7c6");
            assertThat(afterReply.clockRunning()).isTrue();

            clock.advance(30_000);
            assertThat(games.game(OWNER, game.id()).orElseThrow().ownerMs()).isEqualTo(150_000);
            games.move(OWNER, game.id(), 2, "d2d4");
            assertThat(games.game(OWNER, game.id()).orElseThrow().ownerMs()).isEqualTo(150_000);
            reply(games, game.id(), 3, "d7d5");

            // Early, the check changes nothing; at zero the game is lost, whatever move is sent.
            clock.advance(149_999);
            assertThat(games.checkClock(OWNER, game.id())).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, game.id()).orElseThrow().finished()).isFalse();
            clock.advance(1);
            assertThat(games.move(OWNER, game.id(), 4, "e4e5")).isEqualTo(Outcome.DONE);
            Game lost = games.game(OWNER, game.id()).orElseThrow();
            assertThat(lost.ending()).isEqualTo(Ending.TIMEOUT);
            assertThat(lost.result()).isEqualTo(Result.LOSS);
            assertThat(lost.ply()).isEqualTo(4);
            assertThat(lost.ownerMs()).isZero();
            CatalogGame stored = application.getBean(GameCatalog.class)
                    .games(OWNER, query(GameRef.Source.BOT)).games().getFirst();
            assertThat(stored.status()).isEqualTo(CatalogGame.Status.OUT_OF_TIME);
            assertThat(stored.clocks()).containsExactly(18_000, 18_000, 15_000, 18_000);
        }
    }

    @Test
    void aGameWithoutAClockNeverRunsOutAndIsStoredWithoutTimes() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = play(games, games.start(OWNER, 1500, 7, false, Side.WHITE, List.of(CARO_KANN), false).game(),
                    List.of("e2e4", "c7c6"));
            assertThat(game.timed()).isFalse();
            assertThat(game.minutes()).isEqualTo(7);
            assertThat(game.clockRunning()).isFalse();

            clock.advance(24 * 3_600_000L);
            games.checkClock(OWNER, game.id());
            assertThat(games.game(OWNER, game.id()).orElseThrow().finished()).isFalse();
            assertThat(games.move(OWNER, game.id(), 2, "d2d4")).isEqualTo(Outcome.DONE);
            games.resign(OWNER, game.id());

            assertThat(games.game(OWNER, game.id()).orElseThrow().ending()).isEqualTo(Ending.RESIGNATION);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 0, 0, 1, 0, 0, false));
            CatalogGame stored = application.getBean(GameCatalog.class)
                    .games(OWNER, query(GameRef.Source.BOT)).games().getFirst();
            assertThat(stored.timeControl()).isNull();
            assertThat(stored.clocks()).isEmpty();
            assertThat(stored.speed()).isEqualTo(CatalogGame.Speed.CORRESPONDENCE);
        }
    }

    @Test
    void aTimeoutAgainstABareKingIsADraw() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(CARO_KANN), false).game();
            // Set as played, because reaching a bare king takes dozens of moves.
            application.getBean(JdbcTemplate.class).update("""
                    UPDATE training_bot_game SET ply = ?, moves_uci = ?, clocks = ?, owner_ms = 1000, owner_since_ms = ?
                    """, BARE_BLACK_KING.split(" ").length, BARE_BLACK_KING,
                    "1 ".repeat(BARE_BLACK_KING.split(" ").length).strip(), clock.millis());
            clock.advance(1_000);

            games.checkClock(OWNER, game.id());

            assertThat(games.game(OWNER, game.id()).orElseThrow().ending()).isEqualTo(Ending.TIMEOUT);
            assertThat(games.game(OWNER, game.id()).orElseThrow().result()).isEqualTo(Result.DRAW);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 0, 1, 0, 0, 0, false));
        }
    }

    @Test
    void aCasualGameCountsInNoRating() {
        try (var application = start()) {
            BotGames games = games(application);
            play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(LONDON), false).game(), FOOLS_MATE);

            Game won = play(games, games.start(OWNER, 1500, 10, false, Side.BLACK, List.of(LONDON), true).game(), FOOLS_MATE);
            assertThat(won.casual()).isTrue();
            assertThat(won.result()).isEqualTo(Result.WIN);
            CatalogGame stored = application.getBean(GameCatalog.class)
                    .games(OWNER, query(GameRef.Source.BOT)).games().stream()
                    .filter(game -> game.ref().equals(won.stored())).findFirst().orElseThrow();
            assertThat(stored.rated()).isFalse();

            // A loss does not end the streak either.
            Game lost = play(games, games.start(OWNER, 1500, 10, false, Side.BLACK, List.of(LONDON), true).game(), List.of("d2d4", "g8f6"));
            games.resign(OWNER, lost.id());
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 1, 0, 0, 1, 1, false));
        }
    }

    @Test
    void aCasualGameTakesMovesBackUntilTheFirst() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = play(games, games.start(OWNER, 1500, 10, false, Side.WHITE, List.of(), true).game(),
                    List.of("e2e4", "e7e5", "g1f3", "b8c6"));
            assertThat(games.takeBack("other-id", game.id(), 4)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.takeBack(OWNER, game.id(), 2)).isEqualTo(Outcome.STALE);
            assertThat(games.takeBack(OWNER, game.id(), 4)).isEqualTo(Outcome.DONE);
            // The same press again, such as a double click, takes nothing more.
            assertThat(games.takeBack(OWNER, game.id(), 4)).isEqualTo(Outcome.STALE);
            Game back = games.game(OWNER, game.id()).orElseThrow();
            assertThat(back.moves()).containsExactly("e2e4", "e7e5");
            assertThat(back.ownerToMove()).isTrue();

            assertThat(games.move(OWNER, game.id(), 2, "f1c4")).isEqualTo(Outcome.DONE);
            assertThat(games.takeBack(OWNER, game.id(), 3)).isEqualTo(Outcome.STALE);
            // An answer to the move that was taken back is not played to the new one.
            assertThat(games.reply(OWNER, game.id(), List.of("e2e4", "e7e5", "g1f3"), "b8c6")).isEqualTo(Outcome.STALE);
            assertThat(reply(games, game.id(), 3, "g8f6")).isEqualTo(Outcome.DONE);

            assertThat(games.takeBack(OWNER, game.id(), 4)).isEqualTo(Outcome.DONE);
            assertThat(games.takeBack(OWNER, game.id(), 2)).isEqualTo(Outcome.DONE);
            assertThat(games.takeBack(OWNER, game.id(), 0)).isEqualTo(Outcome.STALE);
            assertThat(games.game(OWNER, game.id()).orElseThrow().started()).isFalse();

            // Only the moves that stood are stored, and a finished game keeps them.
            play(games, game, List.of("e2e4", "e7e5"));
            games.resign(OWNER, game.id());
            assertThat(games.takeBack(OWNER, game.id(), 2)).isEqualTo(Outcome.STALE);
            assertThat(application.getBean(GameReviews.class)
                    .review(OWNER, games.game(OWNER, game.id()).orElseThrow().stored(), null).orElseThrow().plies())
                    .extracting(GameReviews.Ply::uci).containsExactly("e2e4", "e7e5");
        }
    }

    @Test
    void asBlackStockfishsFirstMoveStays() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = play(games, games.start(OWNER, 1500, 10, false, Side.BLACK, List.of(), true).game(),
                    List.of("d2d4", "d7d5", "c2c4"));
            assertThat(games.takeBack(OWNER, game.id(), 3)).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, game.id()).orElseThrow().moves()).containsExactly("d2d4");
            assertThat(games.takeBack(OWNER, game.id(), 1)).isEqualTo(Outcome.STALE);
        }
    }

    @Test
    void aRatedGameTakesNoMoveBack() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = play(games, games.start(OWNER, 1500, 10, false, Side.WHITE, List.of(), false).game(), List.of("e2e4", "e7e5"));
            assertThat(games.takeBack(OWNER, game.id(), 2)).isEqualTo(Outcome.RATED);
            assertThat(games.game(OWNER, game.id()).orElseThrow().ply()).isEqualTo(2);
        }
    }

    @Test
    void anAbortedGameIsGoneAndEndsTheStreakOnlyWhenAsked() {
        try (var application = start()) {
            BotGames games = games(application);
            play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(LONDON), false).game(), FOOLS_MATE);
            var kept = new BotGames.RatingRecord(1500, 1, 0, 0, 1, 1, false);

            Game game = play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(LONDON), false).game(), List.of("d2d4", "g8f6"));
            assertThat(games.abort("other-id", game.id(), 2, false)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.abort(OWNER, game.id(), 1, false)).isEqualTo(Outcome.STALE);
            assertThat(games.abort(OWNER, game.id(), 2, false)).isEqualTo(Outcome.CANCELLED);
            assertThat(games.game(OWNER, game.id())).isEmpty();
            assertThat(games.records(OWNER)).containsExactly(kept);
            assertThat(application.getBean(GameCatalog.class).games(OWNER, query(GameRef.Source.BOT)).total()).isEqualTo(1);

            // A casual game had nothing to save.
            Game shown = play(games, games.start(OWNER, 1500, 10, false, Side.BLACK, List.of(LONDON), true).game(), List.of("d2d4", "g8f6"));
            assertThat(games.abort(OWNER, shown.id(), 2, true)).isEqualTo(Outcome.CANCELLED);
            assertThat(games.records(OWNER)).containsExactly(kept);

            Game losing = play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(LONDON), false).game(), List.of("d2d4", "g8f6"));
            assertThat(games.abort(OWNER, losing.id(), 2, true)).isEqualTo(Outcome.CANCELLED);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 1, 0, 0, 0, 1, false));

            // Out of time it is lost, whatever is asked.
            Game late = play(games, games.start(OWNER, 1500, 3, true, Side.WHITE, List.of(), false).game(), List.of("e2e4", "e7e5"));
            clock.advance(180_000);
            assertThat(games.abort(OWNER, late.id(), 2, false)).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, late.id()).orElseThrow().ending()).isEqualTo(Ending.TIMEOUT);
        }
    }

    @Test
    void aDrawByAgreementEndsTheStreakAndIsStored() {
        try (var application = start()) {
            BotGames games = games(application);
            play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(LONDON), false).game(), FOOLS_MATE);
            Game game = play(games, games.start(OWNER, 1500, 3, true, Side.WHITE, List.of(), false).game(), List.of("e2e4", "e7e5"));
            assertThat(games.agreeDraw("other-id", game.id(), 2)).isEqualTo(Outcome.NOT_FOUND);
            assertThat(games.agreeDraw(OWNER, game.id(), 1)).isEqualTo(Outcome.STALE);
            assertThat(games.agreeDraw(OWNER, game.id(), 2)).isEqualTo(Outcome.DONE);
            Game drawn = games.game(OWNER, game.id()).orElseThrow();
            assertThat(drawn.ending()).isEqualTo(Ending.AGREEMENT);
            assertThat(drawn.result()).isEqualTo(Result.DRAW);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 1, 1, 0, 0, 1, false));
            assertThat(application.getBean(GameCatalog.class).games(OWNER, query(GameRef.Source.BOT)).total()).isEqualTo(2);

            // Out of time it is lost, not drawn.
            Game late = play(games, games.start(OWNER, 1500, 3, true, Side.WHITE, List.of(), false).game(), List.of("e2e4", "e7e5"));
            clock.advance(180_000);
            assertThat(games.agreeDraw(OWNER, late.id(), 2)).isEqualTo(Outcome.DONE);
            assertThat(games.game(OWNER, late.id()).orElseThrow().ending()).isEqualTo(Ending.TIMEOUT);
        }
    }

    @Test
    void theOwnerTakesTheChosenSideWithoutAnOpeningAndTheOtherSideOfAnOpening() {
        try (var application = start()) {
            BotGames games = games(application);
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(), false).game().ownerSide()).isEqualTo(Side.WHITE);
            assertThat(games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(), false).game().ownerSide()).isEqualTo(Side.BLACK);
            // The bot plays the London as White, whichever side was asked for.
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game().ownerSide()).isEqualTo(Side.BLACK);
        }
    }

    @Test
    void aGameTheOwnerHasNotMovedInGivesWayToTheNextAndStartsWithTheirFirstMove() {
        try (var application = start()) {
            BotGames games = games(application);
            Game waiting = play(games, games.start(OWNER, 1500, 10, true, Side.BLACK, List.of(), false).game(), List.of("d2d4"));
            // A refused opening leaves it as it was.
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(new Opening(null, "No Such Opening")), false).outcome())
                    .isEqualTo(StartOutcome.OPENING_NOT_FOUND);
            assertThat(games.latest(OWNER)).contains(waiting);

            Game game = games.start(OWNER, 1200, 5, true, Side.WHITE, List.of(), false).game();
            assertThat(games.latest(OWNER)).contains(game);
            assertThat(games.game(OWNER, waiting.id())).isEmpty();
            assertThat(games.records(OWNER)).isEmpty();

            clock.advance(86_400_000);
            Instant firstMove = clock.instant();
            games.move(OWNER, game.id(), 0, "e2e4");
            // From here on it is a game, also while the bot has still to answer.
            assertThat(games.start(OWNER, 1200, 5, true, Side.WHITE, List.of(), false).outcome()).isEqualTo(StartOutcome.IN_PROGRESS);
            clock.advance(5_000);
            reply(games, game.id(), 1, "e7e5");
            games.resign(OWNER, game.id());
            assertThat(application.getBean(GameCatalog.class).games(OWNER, query(GameRef.Source.BOT)).games().getFirst()
                    .playedAt()).isEqualTo(firstMove);
        }
    }

    @Test
    void repetitionDrawsTheGameAndResetsTheStreak() {
        try (var application = start()) {
            BotGames games = games(application);
            play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), FOOLS_MATE);
            Game drawn = play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), List.of(
                    "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"));
            assertThat(drawn.ending()).isEqualTo(Ending.THREEFOLD_REPETITION);
            assertThat(drawn.result()).isEqualTo(Result.DRAW);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 1, 1, 0, 0, 1, false));
        }
    }

    @Test
    void leavingBeforeTheOwnersFirstMoveCountsNowhere() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = play(games, games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON), false).game(), List.of("d2d4"));
            assertThat(games.resign("other-id", game.id())).isEqualTo(Outcome.NOT_FOUND);

            assertThat(games.resign(OWNER, game.id())).isEqualTo(Outcome.CANCELLED);

            assertThat(games.latest(OWNER)).isEmpty();
            assertThat(games.records(OWNER)).isEmpty();
            assertThat(application.getBean(GameCatalog.class).games(OWNER, query(GameRef.Source.BOT)).total()).isZero();
        }
    }

    @Test
    void oneGameIsPlayedAtATimeAndAnExpiredOneMakesRoom() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(CARO_KANN), false).game();
            games.move(OWNER, game.id(), 0, "e2e4");
            reply(games, game.id(), 1, "c7c6");
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(), false).outcome()).isEqualTo(StartOutcome.IN_PROGRESS);
            assertThat(games.start("other-id", 1500, 10, true, Side.WHITE, List.of(), false).outcome()).isEqualTo(StartOutcome.STARTED);

            clock.advance(600_000);
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON, CARO_KANN), false).outcome()).isEqualTo(StartOutcome.STARTED);
            assertThat(games.records(OWNER)).containsExactly(new BotGames.RatingRecord(1500, 0, 0, 1, 0, 0, false));
            // Only the new game is kept here; the finished one is in Games.
            Game latest = games.latest(OWNER).orElseThrow();
            assertThat(latest.finished()).isFalse();
            assertThat(latest.openings()).containsExactly(LONDON, CARO_KANN);
            assertThat(games.game(OWNER, game.id())).isEmpty();
        }
    }

    @Test
    void severalOpeningsArePickedAtRandomWithTheSideThatFollows() {
        try (var application = start()) {
            BotGames games = games(application);
            var sides = new java.util.HashSet<Side>();
            for (int index = 0; index < 20; index++) {
                Game game = games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(LONDON, CARO_KANN), false).game();
                sides.add(game.ownerSide());
                List<String> book = games.bookMoves(OWNER, game.id());
                // As White the bot opens the London at once; the Caro-Kann waits for the owner's move.
                assertThat(book).isEqualTo(game.ownerSide() == Side.BLACK ? List.of("d2d4") : List.of());
                games.resign(OWNER, game.id());
            }
            assertThat(sides).containsExactlyInAnyOrder(Side.WHITE, Side.BLACK);
        }
    }

    @Test
    void theBookEndsWhenTheOwnerLeavesTheLine() {
        try (var application = start()) {
            BotGames games = games(application);
            Game game = games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(CARO_KANN), false).game();
            games.move(OWNER, game.id(), 0, "e2e4");
            assertThat(games.bookMoves(OWNER, game.id())).containsExactly("c7c6");
            reply(games, game.id(), 1, "c7c6");
            games.move(OWNER, game.id(), 2, "h2h4");
            assertThat(games.bookMoves(OWNER, game.id())).isEmpty();
        }
    }

    @Test
    void refusesUnknownOpeningsBadSettingsAndStaleOrIllegalMoves() {
        try (var application = start()) {
            BotGames games = games(application);
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(new Opening(null, "No Such Opening")), false).outcome())
                    .isEqualTo(StartOutcome.OPENING_NOT_FOUND);
            assertThat(games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(new Opening(99L, null)), false).outcome())
                    .isEqualTo(StartOutcome.REPERTOIRE_NOT_FOUND);
            assertThatThrownBy(() -> games.start(OWNER, 1525, 10, true, Side.WHITE, List.of(), false)).isInstanceOf(IllegalArgumentException.class);
            for (int minutes : new int[] {0, BotGames.MAX_MINUTES + 1}) {
                assertThatThrownBy(() -> games.start(OWNER, 1500, minutes, true, Side.WHITE, List.of(), false))
                        .isInstanceOf(IllegalArgumentException.class);
            }
            assertThatThrownBy(() -> games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(), true)).isInstanceOf(IllegalArgumentException.class);
            assertThat(games.latest(OWNER)).isEmpty();

            Game game = games.start(OWNER, 1500, 10, true, Side.WHITE, List.of(CARO_KANN), false).game();
            assertThat(games.move(OWNER, game.id(), 0, "e2e5")).isEqualTo(Outcome.ILLEGAL_MOVE);
            assertThat(games.move(OWNER, game.id(), 2, "e2e4")).isEqualTo(Outcome.STALE);
            assertThat(games.move("other-id", game.id(), 0, "e2e4")).isEqualTo(Outcome.NOT_FOUND);
            assertThat(reply(games, game.id(), 0, "e2e4")).isEqualTo(Outcome.STALE);
            assertThat(games.move(OWNER, game.id(), 0, "e2e4")).isEqualTo(Outcome.DONE);
            assertThat(games.move(OWNER, game.id(), 0, "e2e4")).isEqualTo(Outcome.STALE);
            assertThat(games.game(OWNER, game.id()).orElseThrow().ply()).isEqualTo(1);
        }
    }

    /** Plays the moves in turn, the owner's and the bot's, and returns the game as it then stands. */
    private static Game play(BotGames games, Game game, List<String> moves) {
        for (int ply = 0; ply < moves.size(); ply++) {
            boolean owner = (ply % 2 == 0) == (game.ownerSide() == Side.WHITE);
            Outcome outcome = owner ? games.move(OWNER, game.id(), ply, moves.get(ply))
                    : reply(games, game.id(), ply, moves.get(ply));
            assertThat(outcome).isEqualTo(Outcome.DONE);
        }
        return games.game(OWNER, game.id()).orElseThrow();
    }

    /** The bot's move at {@code ply}, chosen for the moves before it. */
    private static Outcome reply(BotGames games, long gameId, int ply, String uci) {
        List<String> moves = games.game(OWNER, gameId).orElseThrow().moves();
        return games.reply(OWNER, gameId, moves.subList(0, Math.min(ply, moves.size())), uci);
    }

    private static GameCatalogQuery query(GameRef.Source source) {
        return new GameCatalogQuery(0, 50, null, null, null, null, null, null, null, null, null,
                GameCatalogQuery.Sort.NEWEST, source);
    }

    private BotGames games(ConfigurableApplicationContext application) {
        return new BotGameService(application.getBean(BotGameStore.class), application.getBean(BotOpenings.class),
                application.getBean(BotGameArchive.class), clock, new Random(5));
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }

    private static final class TestClock extends Clock {

        private Instant now = Instant.parse("2026-12-25T10:00:00Z");

        void advance(long millis) {
            now = now.plusMillis(millis);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }

    /** Legal moves after which Black has only the king and White is to move. */
    private static final String BARE_BLACK_KING = "e2e4 f7f5 e4f5 b7b5 f1b5 b8a6 b5d7 e8f7 d7c8 d8d7 c8a6 d7d4 a2a4 d4c4 a6c4 e7e6 c4e6 f7e7 e6g8 "
            + "a8c8 g8h7 g7g6 h7g6 h8g8 g1f3 c7c5 h2h4 e7d6 g6h7 d6e7 h7g8 e7d8 h1g1 d8e7 f3g5 c8b8 f2f3 e7d7 "
            + "b2b3 a7a5 a1a3 c5c4 g8c4 b8a8 c1b2 a8d8 f3f4 d8a8 d1c1 a8a7 b2a1 f8e7 c1d1 d7c8 f5f6 e7c5 c4f1 "
            + "a7a8 d1g4 c8b7 a1e5 a8h8 f1c4 b7a7 d2d4 a7b7 d4c5 h8f8 g5f7 b7c6 g4f5 f8e8 a3a1 e8e7 f6e7 c6b7 "
            + "g1f1 b7a8 c4e2 a8a7 b1a3 a7a8 b3b4 a8b7 b4a5 b7a8";
}
