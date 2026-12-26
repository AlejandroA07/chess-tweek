package com.chesstweek.games.api;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

/**
 * One stored game prepared for review: every position, the phases, and the newest analysis of
 * one side. Owner and opponent findings are always reviewed separately, never combined.
 */
public interface GameReviews {

    /**
     * The version of the tactic-label rules. Raise it whenever a change to the tactic rules can
     * change any label, so stored copies of labels (Own Puzzles) are refreshed once. 1 is the
     * Stage 4 rules; 2 adds the Stage 8B named motifs.
     */
    int TACTIC_RULES_VERSION = 2;

    /**
     * The smallest loss, in expected-score units (20 per percentage point), labelled an
     * inaccuracy. An engine line that scores less than this below the best line is as good a
     * move as the analysis can tell apart.
     */
    int INACCURACY_LOSS = 160;

    /**
     * The account's game, or empty when it is not stored. {@code side} null selects the owner's
     * moves when analyzed, otherwise the opponent's, otherwise no side.
     */
    Optional<GameReview> review(String accountId, GameRef game, Side side);

    enum Side {
        MY_MOVES,
        OPPONENT_MOVES
    }

    /**
     * {@code plies} and {@code phases} are empty or null for games that cannot be analyzed.
     * {@code selected} is null when the chosen side has no stored analysis.
     */
    record GameReview(
            CatalogGame game,
            String initialFen,
            List<Ply> plies,
            Phases phases,
            VersionInfo myMoves,
            VersionInfo opponentMoves,
            SideReview selected) {}

    /** The position after the move is {@code fen}. */
    record Ply(int ply, String color, String san, String uci, String fen) {}

    /** Position indexes; a move belongs to the phase of the position it was played from. */
    record Phases(String source, int middlegameStart, @Nullable Integer endgameStart) {}

    record VersionInfo(
            long id,
            Instant completedAt,
            boolean currentProfile,
            String engineName,
            int moves,
            int inaccuracies,
            int mistakes,
            int blunders) {}

    record SideReview(
            Side side,
            long versionId,
            String analyzedColor,
            String engineName,
            long quickNodes,
            long deepNodes,
            Instant completedAt,
            boolean currentProfile,
            Statistics statistics,
            List<PositionEvaluation> evaluations,
            List<JudgedMove> moves) {}

    /**
     * Losses are averages per judged move: expected score in percentage points, and centipawns
     * capped at 1,000 per move with mates counted as 1,000.
     */
    record Statistics(
            int moves,
            int inaccuracies,
            int mistakes,
            int blunders,
            double averageLoss,
            double averageCentipawnLoss,
            Map<String, PhaseStatistics> byPhase) {}

    record PhaseStatistics(
            int moves,
            int inaccuracies,
            int mistakes,
            int blunders,
            double averageLoss,
            double averageCentipawnLoss) {}

    /**
     * A position's value for White: expected score 0 to 2000, plus the engine score when searched.
     * Only positions around the selected side's moves are present, so the start or final position
     * can be missing.
     */
    record PositionEvaluation(int index, int whiteExpected, @Nullable Integer whiteCp, @Nullable Integer whiteMate) {}

    record JudgedMove(
            int ply,
            String san,
            String uci,
            String fenBefore,
            String phase,
            String pass,
            String label,
            String mateEvent,
            boolean playedBest,
            String bestMove,
            @Nullable String bestMoveSan,
            int expectedBefore,
            int expectedAfter,
            int loss,
            String afterTerminal,
            List<Line> before,
            List<Line> after,
            List<Tactic> tactics,
            @Nullable Positional positional,
            @Nullable OnlyMove onlyMove) {}

    /**
     * Measured differences between the end of the engine's best line and the end of the played
     * move's line, both {@code plies} plies after the judged position. Present only for an
     * inaccuracy, mistake, or blunder with no tactic label, no mate event, and a quiet matched
     * depth; {@code observations} is empty when no measured feature changed. They are
     * observations, not the engine's reasons.
     */
    record Positional(int plies, List<Observation> observations) {

        public Positional {
            observations = List.copyOf(observations);
        }
    }

    /**
     * One measured feature that differs. {@code feature} is one of {@code material},
     * {@code bishop_pair}, {@code king_shelter}, {@code open_files_near_king}, {@code castling},
     * {@code passed_pawns}, {@code isolated_pawns}, {@code doubled_pawns}, {@code development},
     * or {@code mobility}; {@code side} is {@code mover} (the side that played the judged move) or
     * {@code opponent}. {@code best} and {@code played} are the feature's values at the end of
     * each line; {@code squares} names the passed pawns that only the line with more of them has.
     */
    record Observation(String feature, String side, int best, int played, List<String> squares) {

        public Observation {
            squares = List.copyOf(squares);
        }
    }

    /**
     * The best move was the only good one: the next engine line from the judged position scored
     * {@code gap} expected-score units (20 per percentage point) less.
     */
    record OnlyMove(String nextBestMove, String nextBestSan, int gap) {}

    /**
     * A conservative tactic label proven from the stored engine lines. {@code theme} is one of
     * {@code allowed_mate}, {@code missed_mate}, {@code back_rank}, {@code hanging_piece},
     * {@code fork}, {@code discovered_check}, {@code discovered_attack}, {@code pin},
     * {@code skewer}, {@code removing_defender}, {@code trapped_piece}, {@code deflection},
     * {@code in_between_move}, or {@code general_tactics}; {@code kind} is {@code allowed} (from
     * the opponent's reply line) or {@code missed} (from the best line). {@code piece} and
     * {@code square} name the theme's key piece when known, {@code targets} lists the squares it
     * acts on, and {@code lineIndex} is the zero-based index in that line of the move after which
     * the pattern is on the board, or null when the theme has no single such move.
     */
    record Tactic(
            String theme,
            String kind,
            @Nullable String piece,
            @Nullable String square,
            List<String> targets,
            @Nullable Integer lineIndex) {

        public Tactic {
            targets = targets == null ? List.of() : List.copyOf(targets);
        }

        /** A label without a line index. */
        public Tactic(String theme, String kind, String piece, String square, List<String> targets) {
            this(theme, kind, piece, square, targets, null);
        }
    }

    /** One engine line from the side to move; {@code pvSan} stops at the first move that is not legal. */
    record Line(
            String move,
            String moveSan,
            @Nullable Integer cp,
            @Nullable Integer mate,
            int win,
            int draw,
            int loss,
            List<String> pv,
            List<String> pvSan) {}
}
