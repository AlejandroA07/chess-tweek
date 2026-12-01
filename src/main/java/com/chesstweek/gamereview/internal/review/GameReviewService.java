package com.chesstweek.gamereview.internal.review;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;
import org.springframework.stereotype.Service;

import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.gamereview.internal.analysis.ExpectedScore;
import com.chesstweek.gamereview.internal.analysis.GamePhases;
import com.chesstweek.gamereview.internal.analysis.ReplayedGame;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader.StoredLine;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader.StoredMove;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader.StoredVersion;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionStore;
import com.chesstweek.gamereview.internal.persistence.GameLookup;

/** Builds a review from the stored game and the newest stored analysis of one side. */
@Service
public class GameReviewService implements GameReviews {

    /** Centipawn losses are capped per move, and a mate counts as this many centipawns. */
    static final int CENTIPAWN_CAP = 1_000;
    private static final List<String> PHASES = List.of("opening", "middlegame", "endgame");
    /** The next best line must score at least this much less (20 percentage points) for an only move. */
    static final int ONLY_MOVE_GAP = 20 * ExpectedScore.UNITS_PER_PERCENTAGE_POINT;

    private final GameLookup games;
    private final AnalysisVersionReader versions;

    GameReviewService(GameLookup games, AnalysisVersionReader versions) {
        this.games = games;
        this.versions = versions;
    }

    @Override
    public Optional<GameReview> review(String accountId, GameRef gameRef, Side side) {
        CatalogGame game = games.find(accountId, gameRef).orElse(null);
        if (game == null) {
            return Optional.empty();
        }
        if (!game.analysisEligible()) {
            return Optional.of(new GameReview(game, null, List.of(), null, null, null, null));
        }
        ReplayedGame replay = ReplayedGame.fromSan(game.movesSan());
        StoredVersion mine = versions.newest(accountId, gameRef, AnalysisVersionStore.Side.OWNER).orElse(null);
        StoredVersion theirs = versions.newest(accountId, gameRef, AnalysisVersionStore.Side.OPPONENT).orElse(null);
        Side chosen = side != null ? side : mine != null ? Side.MY_MOVES : theirs != null ? Side.OPPONENT_MOVES : null;
        StoredVersion selected = chosen == Side.MY_MOVES ? mine : chosen == Side.OPPONENT_MOVES ? theirs : null;

        Phases phases = selected != null
                ? new Phases(selected.phaseSource(), selected.middlegameStart(), selected.endgameStart())
                : phases(GamePhases.of(game.phaseDivision(), replay));
        return Optional.of(new GameReview(
                game,
                replay.positions().getFirst().fen(),
                plies(replay),
                phases,
                info(mine),
                info(theirs),
                selected == null ? null : sideReview(chosen, selected, versions.moves(selected.id()), replay)));
    }

    private static List<Ply> plies(ReplayedGame replay) {
        return replay.moves().stream()
                .map(move -> new Ply(
                        move.ply(),
                        move.mover() == ReplayedGame.Color.WHITE ? "white" : "black",
                        move.san(),
                        move.uci(),
                        replay.after(move.ply()).fen()))
                .toList();
    }

    private static Phases phases(GamePhases phases) {
        return new Phases(
                phases.source() == GamePhases.Source.SUPPLIED ? "supplied" : "inferred",
                phases.middlegameStart(),
                phases.endgameStart());
    }

    private static VersionInfo info(StoredVersion version) {
        return version == null ? null
                : new VersionInfo(version.id(), version.completedAt(), version.currentProfile(),
                        version.moveCount(), version.inaccuracies(), version.mistakes(), version.blunders());
    }

    private static SideReview sideReview(
            Side side, StoredVersion version, List<StoredMove> stored, ReplayedGame replay) {
        List<JudgedMove> moves = stored.stream().map(move -> judgedMove(move, previous(replay, move.ply()))).toList();
        return new SideReview(
                side,
                version.id(),
                version.analyzedColor(),
                version.engineName(),
                version.quickNodes(),
                version.deepNodes(),
                version.completedAt(),
                version.currentProfile(),
                statistics(stored),
                evaluations(stored),
                moves);
    }

    /** The opponent's move into {@code ply}, or null for the first move or a ply the game lacks. */
    static TacticDetector.Previous previous(ReplayedGame replay, int ply) {
        if (ply < 2 || ply > replay.plyCount()) {
            return null;
        }
        return new TacticDetector.Previous(replay.before(ply - 1).fen(), replay.moves().get(ply - 2).uci());
    }

    /**
     * The review of one judged move: its lines with SAN, proven tactic labels, measured positional
     * observations, and only-move signal. A game review and a playthrough move share it.
     */
    public static JudgedMove judgedMove(StoredMove move, TacticDetector.Previous previous) {
        List<String> bestPv = move.before().isEmpty() ? List.of() : move.before().getFirst().pv();
        List<String> replyPv = move.after().isEmpty() ? List.of() : move.after().getFirst().pv();
        List<Tactic> tactics = TacticDetector.detect(
                move.fenBefore(), move.uci(), move.label(), move.mateEvent(), bestPv, replyPv, previous);
        return new JudgedMove(
                move.ply(),
                move.san(),
                move.uci(),
                move.fenBefore(),
                move.phase(),
                move.pass(),
                move.label(),
                move.mateEvent(),
                move.playedBest(),
                move.bestMove(),
                firstSan(move.fenBefore(), move.bestMove()),
                move.expectedBefore(),
                move.expectedAfter(),
                move.loss(),
                move.afterTerminal(),
                lines(move.fenBefore(), move.before()),
                move.after().isEmpty() ? List.of() : lines(fenAfter(move), move.after()),
                tactics,
                positional(move, tactics, bestPv, replyPv),
                onlyMove(move));
    }

    /** Measured observations for a labelled move that no tactic or mate explains, or null. */
    static Positional positional(StoredMove move, List<Tactic> tactics, List<String> bestPv, List<String> replyPv) {
        if (move.label().equals("none") || move.playedBest() || !tactics.isEmpty()
                || !move.mateEvent().equals("none") || !move.afterTerminal().equals("none")) {
            return null;
        }
        try {
            var before = new ChessGame(move.fenBefore());
            Move played = before.getMove(NotationType.UCI, move.uci());
            if (played == null || !before.isLegalMove(played)) {
                return null;
            }
            return PositionalObservations.observe(before, played, bestPv, replyPv, move.phase().equals("opening"));
        } catch (RuntimeException exception) {
            // An unreadable stored position yields no observation rather than a wrong one.
            return null;
        }
    }

    /**
     * For a labelled move, the second engine line when it scored at least {@link #ONLY_MOVE_GAP}
     * less than the best line, so the best move was the only one that kept the score; otherwise null.
     */
    static OnlyMove onlyMove(StoredMove move) {
        if (move.label().equals("none") || move.before().size() < 2) {
            return null;
        }
        StoredLine best = move.before().get(0);
        StoredLine next = move.before().get(1);
        int gap = expected(best) - expected(next);
        return gap >= ONLY_MOVE_GAP ? new OnlyMove(next.move(), firstSan(move.fenBefore(), next.move()), gap) : null;
    }

    private static int expected(StoredLine line) {
        return 2 * line.win() + line.draw();
    }

    private static List<Line> lines(String fen, List<StoredLine> stored) {
        return stored.stream()
                .map(line -> {
                    List<String> pvSan = san(fen, line.pv());
                    return new Line(
                            line.move(),
                            pvSan.isEmpty() ? line.move() : pvSan.getFirst(),
                            line.cp(),
                            line.mate(),
                            line.win(),
                            line.draw(),
                            line.loss(),
                            line.pv(),
                            pvSan);
                })
                .toList();
    }

    /**
     * SAN for a UCI variation from {@code fen}, stopping at the first move that is not legal.
     * A position the library cannot read gives no SAN at all.
     */
    static List<String> san(String fen, List<String> uciMoves) {
        var sans = new ArrayList<String>(uciMoves.size());
        try {
            var game = new ChessGame(fen);
            for (String uci : uciMoves) {
                Move move = game.getMove(NotationType.UCI, uci);
                if (move == null || !game.isLegalMove(move)) {
                    break;
                }
                sans.add(game.getNotation(NotationType.SAN, move));
                game.playMove(move);
            }
        } catch (RuntimeException exception) {
            // Keep the moves converted so far; the UCI variation is still returned.
        }
        return List.copyOf(sans);
    }

    private static String firstSan(String fen, String uci) {
        List<String> sans = san(fen, List.of(uci));
        return sans.isEmpty() ? uci : sans.getFirst();
    }

    /** The position after the stored move; a stored move that does not replay is invalid data. */
    private static String fenAfter(StoredMove move) {
        try {
            var game = new ChessGame(move.fenBefore());
            Move played = game.getMove(NotationType.UCI, move.uci());
            if (played == null || !game.isLegalMove(played)) {
                throw new IllegalStateException("Stored move does not replay");
            }
            game.playMove(played);
            return game.getFen();
        } catch (IllegalStateException exception) {
            throw exception;
        } catch (RuntimeException exception) {
            throw new IllegalStateException("Stored move does not replay", exception);
        }
    }

    static Statistics statistics(List<StoredMove> moves) {
        var byPhase = new LinkedHashMap<String, PhaseStatistics>();
        for (String phase : PHASES) {
            List<StoredMove> inPhase = moves.stream().filter(move -> move.phase().equals(phase)).toList();
            byPhase.put(phase, new PhaseStatistics(
                    inPhase.size(),
                    count(inPhase, "inaccuracy"),
                    count(inPhase, "mistake"),
                    count(inPhase, "blunder"),
                    averageLoss(inPhase),
                    averageCentipawnLoss(inPhase)));
        }
        return new Statistics(
                moves.size(),
                count(moves, "inaccuracy"),
                count(moves, "mistake"),
                count(moves, "blunder"),
                averageLoss(moves),
                averageCentipawnLoss(moves),
                Collections.unmodifiableMap(byPhase));
    }

    /** The mover's centipawn drop from the best line before to the best line after, capped. */
    static int centipawnLoss(StoredMove move) {
        if (move.playedBest()) {
            return 0;
        }
        int before = centipawns(move.before().getFirst());
        int after = switch (move.afterTerminal()) {
            case "checkmate" -> CENTIPAWN_CAP;
            case "stalemate" -> 0;
            default -> -centipawns(move.after().getFirst());
        };
        return Math.min(CENTIPAWN_CAP, Math.max(0, before - after));
    }

    private static int centipawns(StoredLine line) {
        if (line.mate() != null) {
            return line.mate() > 0 ? CENTIPAWN_CAP : -CENTIPAWN_CAP;
        }
        return Math.clamp(line.cp(), -CENTIPAWN_CAP, CENTIPAWN_CAP);
    }

    /** White's view of each position the analysis searched, in position order. */
    static List<PositionEvaluation> evaluations(List<StoredMove> moves) {
        var byIndex = new TreeMap<Integer, PositionEvaluation>();
        for (StoredMove move : moves) {
            boolean whiteMoved = move.fenBefore().split(" ")[1].equals("w");
            int before = move.ply() - 1;
            byIndex.put(before, forWhite(before, move.before().getFirst(), whiteMoved));
            int after = move.ply();
            if (move.afterTerminal().equals("none")) {
                byIndex.put(after, forWhite(after, move.after().getFirst(), !whiteMoved));
            } else {
                int moverScore = move.afterTerminal().equals("checkmate") ? ExpectedScore.MAX : ExpectedScore.MAX / 2;
                byIndex.put(after, new PositionEvaluation(
                        after, whiteMoved ? moverScore : ExpectedScore.MAX - moverScore, null, null));
            }
        }
        return List.copyOf(byIndex.values());
    }

    private static PositionEvaluation forWhite(int index, StoredLine line, boolean whiteToMove) {
        int expected = 2 * line.win() + line.draw();
        int sign = whiteToMove ? 1 : -1;
        return new PositionEvaluation(
                index,
                whiteToMove ? expected : ExpectedScore.MAX - expected,
                line.cp() == null ? null : sign * line.cp(),
                line.mate() == null ? null : sign * line.mate());
    }

    private static int count(List<StoredMove> moves, String label) {
        return (int) moves.stream().filter(move -> move.label().equals(label)).count();
    }

    private static double averageLoss(List<StoredMove> moves) {
        if (moves.isEmpty()) {
            return 0;
        }
        double units = moves.stream().mapToInt(StoredMove::loss).average().orElse(0);
        return round(units / ExpectedScore.UNITS_PER_PERCENTAGE_POINT);
    }

    private static double averageCentipawnLoss(List<StoredMove> moves) {
        return round(moves.stream().mapToInt(GameReviewService::centipawnLoss).average().orElse(0));
    }

    private static double round(double value) {
        return Math.round(value * 10) / 10.0;
    }
}
