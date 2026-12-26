package com.chesstweek.games.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.games.api.MoveJudge.Depth;
import com.chesstweek.games.api.MoveJudge.Status;
import com.chesstweek.games.application.EngineProfileStore;
import com.chesstweek.shared.chess.ExplorerPosition;

class StockfishMoveJudgeServiceTest {

    private static final EngineProfile PROFILE = new EngineProfile(
            7, "Stockfish 19", 2, 256, 3, 6, 1_000_000, 1_180_000, 750, 3_000,
            880_000, 3_540_000, Instant.parse("2026-11-14T09:00:00Z"));
    private static final ExplorerPosition BLACK_TO_MOVE = ExplorerPosition.parse(
            "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2").orElseThrow();
    private static final String AFTER_C5 = "rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3";
    private static final ExplorerPosition BEFORE_MATE = ExplorerPosition.parse(
            "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2").orElseThrow();

    @Test
    void judgesTheMoveFromTwoQuickSearchesWithTheGameAnalysisSettings(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> position.endsWith(BLACK_TO_MOVE.fen())
                ? List.of(
                        "info depth 18 multipv 1 score cp 30 wdl 100 800 100 nodes 880000 pv g8f6 e2e3 c7c5",
                        "info depth 18 multipv 2 score cp 10 wdl 80 800 120 nodes 880000 pv c7c5 e2e3",
                        "bestmove g8f6")
                : List.of(
                        "info depth 18 multipv 1 score cp 80 wdl 400 600 0 nodes 880000 pv d4c5 e7e6 b1c3",
                        "bestmove d4c5"));

        MoveJudge.Result result = service(directory, engine, PROFILE).judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK);

        assertThat(result.status()).isEqualTo(Status.READY);
        MoveJudge.Judgement judgement = result.judgement();
        // Black's expected score falls from 50% to 30%: 20 points is a mistake.
        assertThat(judgement.playedBest()).isFalse();
        assertThat(judgement.label()).isEqualTo(MoveJudge.Label.MISTAKE);
        assertThat(judgement.mateEvent()).isEqualTo(MoveJudge.MateEvent.NONE);
        assertThat(judgement.lossPercentagePoints()).isEqualTo(20.0);
        // Both scores are from White's side.
        assertThat(judgement.scoreBefore()).isEqualTo(new MoveJudge.Score(-30, null));
        assertThat(judgement.scoreAfter()).isEqualTo(new MoveJudge.Score(80, null));
        // White's expected score for the evaluation bar: 50% before, 70% after.
        assertThat(judgement.whiteExpectedBefore()).isEqualTo(1000);
        assertThat(judgement.whiteExpectedAfter()).isEqualTo(1400);
        assertThat(judgement.bestLine()).containsExactly("g8f6", "e2e3", "c7c5");
        assertThat(judgement.answerLine()).containsExactly("d4c5", "e7e6", "b1c3");
        assertThat(judgement.ending()).isEqualTo(MoveJudge.Ending.NONE);
        // The Game Review's finding for the coach card, from the same two searches.
        var review = judgement.review();
        assertThat(review.ply()).isEqualTo(4);
        assertThat(review.san()).isEqualTo("c5");
        assertThat(review.phase()).isEqualTo("opening");
        assertThat(review.pass()).isEqualTo("quick");
        assertThat(review.label()).isEqualTo("mistake");
        assertThat(review.bestMoveSan()).isEqualTo("Nf6");
        assertThat(review.expectedBefore()).isEqualTo(1000);
        assertThat(review.expectedAfter()).isEqualTo(600);
        assertThat(review.before()).extracting(line -> line.moveSan()).containsExactly("Nf6", "c5");
        assertThat(review.after().getFirst().pvSan()).containsExactly("dxc5", "e6", "Nc3");
        assertThat(engine.received()).containsSubsequence(
                "setoption name Threads value 2",
                "setoption name Hash value 256",
                "setoption name MultiPV value 3",
                "setoption name UCI_ShowWDL value true",
                "position fen " + BLACK_TO_MOVE.fen(),
                "go nodes 880000",
                "position fen " + AFTER_C5,
                "go nodes 880000");
        assertThat(engine.stopped()).isTrue();
    }

    @Test
    void theDeepDepthUsesTheDeepBudgetAndTheBestMoveIsNeverALoss(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> position.endsWith(BLACK_TO_MOVE.fen())
                ? List.of("info depth 22 multipv 1 score cp 30 wdl 100 800 100 nodes 3540000 pv c7c5 e2e3",
                        "bestmove c7c5")
                : List.of("info depth 22 multipv 1 score cp 80 wdl 400 600 0 nodes 3540000 pv e2e3 b8c6",
                        "bestmove e2e3"));

        MoveJudge.Judgement judgement = service(directory, engine, PROFILE)
                .judge(BLACK_TO_MOVE, "c7c5", Depth.DEEP).judgement();

        assertThat(judgement.playedBest()).isTrue();
        assertThat(judgement.label()).isEqualTo(MoveJudge.Label.NONE);
        assertThat(judgement.lossPercentagePoints()).isZero();
        assertThat(engine.received()).filteredOn(command -> command.startsWith("go "))
                .containsExactly("go nodes 3540000", "go nodes 3540000");
    }

    @Test
    void aMoveThatEndsTheGameIsJudgedOnTheBoardWithoutASecondSearch(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> List.of(
                "info depth 10 multipv 1 score mate 1 wdl 1000 0 0 nodes 100 pv d8h4", "bestmove d8h4"));

        MoveJudge.Judgement judgement = service(directory, engine, PROFILE)
                .judge(BEFORE_MATE, "d8h4", Depth.QUICK).judgement();

        assertThat(judgement.ending()).isEqualTo(MoveJudge.Ending.CHECKMATE);
        assertThat(judgement.playedBest()).isTrue();
        assertThat(judgement.scoreBefore()).isEqualTo(new MoveJudge.Score(null, -1));
        assertThat(judgement.scoreAfter()).isNull();
        assertThat(judgement.answerLine()).isEmpty();
        // Black mated: White's expected score is a loss.
        assertThat(judgement.whiteExpectedAfter()).isZero();
        assertThat(engine.received()).filteredOn(command -> command.startsWith("go ")).hasSize(1);
    }

    @Test
    void missingAMateIsABlunder(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> position.endsWith(BEFORE_MATE.fen())
                ? List.of("info depth 10 multipv 1 score mate 1 wdl 1000 0 0 nodes 100 pv d8h4", "bestmove d8h4")
                : List.of("info depth 10 multipv 1 score cp 0 wdl 50 900 50 nodes 100 pv f1g2", "bestmove f1g2"));

        MoveJudge.Judgement judgement = service(directory, engine, PROFILE)
                .judge(BEFORE_MATE, "g8f6", Depth.QUICK).judgement();

        assertThat(judgement.label()).isEqualTo(MoveJudge.Label.BLUNDER);
        assertThat(judgement.mateEvent()).isEqualTo(MoveJudge.MateEvent.MISSED_MATE);
        assertThat(judgement.bestLine()).containsExactly("d8h4");
    }

    @Test
    void reportsAMissingOrOutdatedProfileAndAFailedSearch(@TempDir Path directory) throws Exception {
        var noLine = engine("Stockfish 19", position -> List.of("bestmove (none)"));

        assertThat(service(directory, noLine, null).judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK).status())
                .isEqualTo(Status.NO_PROFILE);
        assertThat(service(directory, engine("Stockfish 20", position -> List.of()), PROFILE)
                .judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK).status()).isEqualTo(Status.PROFILE_OUTDATED);
        assertThat(service(directory, noLine, PROFILE).judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK).status())
                .isEqualTo(Status.FAILED);
        // The second search failing fails the judgement too.
        var afterFails = engine("Stockfish 19", position -> position.endsWith(BLACK_TO_MOVE.fen())
                ? List.of("info depth 18 multipv 1 score cp 30 wdl 100 800 100 nodes 880000 pv g8f6", "bestmove g8f6")
                : List.of("bestmove (none)"));
        assertThat(service(directory, afterFails, PROFILE).judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK).status())
                .isEqualTo(Status.FAILED);
    }

    @Test
    void namesThePhaseAsTheGameReviewInfersIt() {
        int ply = StockfishMoveJudgeService.ply(BLACK_TO_MOVE);
        assertThat(ply).isEqualTo(4);
        assertThat(StockfishMoveJudgeService.phase(BLACK_TO_MOVE, ply)).isEqualTo("opening");
        ExplorerPosition queens = ExplorerPosition.parse("r3k3/8/8/8/8/8/8/3QK2R w - - 0 30").orElseThrow();
        assertThat(StockfishMoveJudgeService.phase(queens, StockfishMoveJudgeService.ply(queens))).isEqualTo("middlegame");
        ExplorerPosition rooks = ExplorerPosition.parse("r3k3/8/8/8/8/8/8/4K2R w - - 0 30").orElseThrow();
        assertThat(StockfishMoveJudgeService.phase(rooks, StockfishMoveJudgeService.ply(rooks))).isEqualTo("endgame");
    }

    @Test
    void reportsAMissingEngine(@TempDir Path directory) {
        var access = new StockfishEngineAccess(
                new StockfishLocator(null, directory.resolve("bin/stockfish"), directory.resolve("Cellar/stockfish")),
                executable -> {
                    throw new AssertionError("must not launch");
                },
                Duration.ofMillis(300));

        assertThat(new StockfishMoveJudgeService(access, profiles(PROFILE))
                .judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK).status()).isEqualTo(Status.ENGINE_UNAVAILABLE);
    }

    @Test
    void rejectsAnIllegalMoveBeforeStartingTheEngine(@TempDir Path directory) throws Exception {
        var engine = engine("Stockfish 19", position -> {
            throw new AssertionError("must not search");
        });
        var service = service(directory, engine, PROFILE);

        assertThatThrownBy(() -> service.judge(BLACK_TO_MOVE, "e2e4", Depth.QUICK))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.judge(BLACK_TO_MOVE, "c7c5", null))
                .isInstanceOf(IllegalArgumentException.class);
        // The opponent's previous move must lead to the judged position.
        ExplorerPosition start = ExplorerPosition.parse(
                "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2").orElseThrow();
        assertThatThrownBy(() -> service.judge(BLACK_TO_MOVE, "c7c5", Depth.QUICK, new MoveJudge.Previous(start, "g1f3")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(engine.received()).isEmpty();
    }

    private static StockfishMoveJudgeService service(
            Path directory, FakeEngineProcess engine, EngineProfile profile) throws Exception {
        var access = new StockfishEngineAccess(
                StockfishHealthServiceTest.locator(directory), executable -> engine, Duration.ofMillis(300));
        return new StockfishMoveJudgeService(access, profiles(profile));
    }

    private static EngineProfileStore profiles(EngineProfile profile) {
        return new EngineProfileStore() {
            @Override
            public EngineProfile save(EngineProfile saved) {
                throw new AssertionError("not saved");
            }

            @Override
            public Optional<EngineProfile> latest() {
                return Optional.ofNullable(profile);
            }

            @Override
            public Optional<EngineProfile> latestOfBrowser() {
                return Optional.empty();
            }
        };
    }

    private static FakeEngineProcess engine(String name, Function<String, List<String>> search) {
        String[] position = new String[1];
        return new FakeEngineProcess(command -> {
            if (command.equals("uci")) {
                return List.of("id name " + name, "uciok");
            }
            if (command.equals("isready")) {
                return List.of("readyok");
            }
            if (command.startsWith("position ")) {
                position[0] = command;
                return List.of();
            }
            if (command.startsWith("go ")) {
                return new ArrayList<>(search.apply(position[0]));
            }
            return List.of();
        });
    }
}
