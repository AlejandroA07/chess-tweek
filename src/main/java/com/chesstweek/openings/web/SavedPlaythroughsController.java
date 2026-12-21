package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.SavedPlaythroughs;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.web.PlaythroughController.EvaluationResponse;
import com.chesstweek.openings.web.PlaythroughController.JudgementResponse;
import com.chesstweek.openings.web.PlaythroughController.MoveResponse;
import com.chesstweek.openings.web.PlaythroughController.ReplyResponse;
import com.chesstweek.openings.web.PlaythroughController.ScoreResponse;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Playthroughs saved to Games (Stage 10 Part 5d). A save sends the line that was on the board;
 * the server replays every move, checks that each owner move carries its judgement and each other
 * move its reply, bounds every value, and keeps only the checked fields. When a playthrough is
 * opened, SAN, positions, engine lines, and endings are rebuilt from the moves, so only the
 * numbers, labels, and the Game Review finding come from storage. Writes are same-origin and
 * validated before the session check.
 */
@RestController
public final class SavedPlaythroughsController {

    private static final String NOT_FOUND = TrainingErrorCodes.PLAYTHROUGH_NOT_FOUND;
    private static final String TOO_MANY = TrainingErrorCodes.TOO_MANY_PLAYTHROUGHS;
    private static final Set<String> LABELS = Set.of("none", "inaccuracy", "mistake", "blunder");
    private static final Set<String> MATE_EVENTS = Set.of("none", "missed_mate", "allowed_mate");
    private static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");
    /** The largest stored Game Review finding, as JSON: three lines of 64 moves each way, and labels. */
    private static final int MAX_REVIEW_JSON = 40_000;
    private static final int MAX_LINE = 8;
    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<SavedMove>> MOVES = new TypeReference<>() {};

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final SavedPlaythroughs playthroughs;

    SavedPlaythroughsController(LichessSessionAuthorizer sessionAuthorizer, SavedPlaythroughs playthroughs) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.playthroughs = playthroughs;
    }

    @GetMapping("/api/playthroughs")
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new ListResponse(playthroughs.list(accountId).stream().map(SummaryResponse::from).toList())));
    }

    @PostMapping("/api/playthroughs")
    public ResponseEntity<?> save(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) SaveRequest body) {
        Optional<SavedPlaythroughs.Draft> draft = draft(body);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, draft.isPresent(), accountId ->
                playthroughs.save(accountId, draft.get())
                        .<ResponseEntity<?>>map(id -> TrainingRequests.created(new SavedResponse(id)))
                        .orElseGet(() -> TrainingRequests.error(HttpStatus.CONFLICT, TOO_MANY)));
    }

    @PutMapping("/api/playthroughs/{id}")
    public ResponseEntity<?> replace(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") long id,
            @RequestBody(required = false) SaveRequest body) {
        Optional<SavedPlaythroughs.Draft> draft = draft(body);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, draft.isPresent() && id > 0, accountId ->
                playthroughs.replace(accountId, id, draft.get())
                        ? TrainingRequests.ok(new SavedResponse(id))
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, NOT_FOUND));
    }

    @GetMapping("/api/playthroughs/{id}")
    public ResponseEntity<?> find(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") long id) {
        if (id <= 0) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> playthroughs.find(accountId, id)
                .flatMap(SavedPlaythroughsController::opened)
                .<ResponseEntity<?>>map(TrainingRequests::ok)
                .orElseGet(() -> TrainingRequests.error(HttpStatus.NOT_FOUND, NOT_FOUND)));
    }

    @DeleteMapping("/api/playthroughs/{id}")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") long id) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, id > 0, accountId ->
                playthroughs.delete(accountId, id)
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, NOT_FOUND));
    }

    /** The checked draft of a save request, or empty when anything in it is invalid. */
    static Optional<SavedPlaythroughs.Draft> draft(SaveRequest body) {
        if (body == null || body.moves() == null || body.moves().isEmpty()
                || body.moves().size() > SavedPlaythroughs.MAX_PLIES
                || !("white".equals(body.ownerSide()) || "black".equals(body.ownerSide()))
                || (body.title() != null && (body.title().isBlank()
                        || body.title().length() > SavedPlaythroughs.MAX_TITLE_LENGTH
                        || CONTROL.matcher(body.title()).find()))) {
            return Optional.empty();
        }
        Optional<ExplorerPosition> start = ExplorerPosition.parse(body.startFen());
        if (start.isEmpty()) {
            return Optional.empty();
        }
        boolean ownerWhite = body.ownerSide().equals("white");
        ExplorerPosition position = start.get();
        var checked = new ArrayList<SavedMove>(body.moves().size());
        int inaccuracies = 0;
        int mistakes = 0;
        int blunders = 0;
        for (SavedMove move : body.moves()) {
            if (move == null || !position.hasLegalMove()) {
                return Optional.empty();
            }
            Optional<ExplorerLine> played = move.uci() == null
                    ? Optional.empty()
                    : ExplorerLine.play(position, List.of(move.uci()));
            if (played.isEmpty() || move.theory() == null || move.lichessFailed() == null) {
                return Optional.empty();
            }
            ExplorerLine.Step step = played.get().steps().getFirst();
            boolean owner = position.whiteToMove() == ownerWhite;
            if (owner ? !validJudgement(move, position, step) : !validReply(move)) {
                return Optional.empty();
            }
            if (owner) {
                switch (move.judgement().label()) {
                    case "inaccuracy" -> inaccuracies++;
                    case "mistake" -> mistakes++;
                    case "blunder" -> blunders++;
                    default -> { }
                }
            }
            checked.add(new SavedMove(step.uci(), owner ? "owner" : "other",
                    owner ? move.judgement() : null, owner ? null : move.reply(), move.theory(), move.lichessFailed()));
            position = step.position();
        }
        String movesJson;
        try {
            movesJson = JSON.writeValueAsString(checked);
        } catch (JacksonException exception) {
            return Optional.empty();
        }
        return Optional.of(new SavedPlaythroughs.Draft(
                body.title(), start.get().fen(), body.ownerSide(), checked.size(), inaccuracies, mistakes, blunders,
                movesJson));
    }

    private static boolean validJudgement(SavedMove move, ExplorerPosition before, ExplorerLine.Step step) {
        SavedJudgement judgement = move.judgement();
        if (!"owner".equals(move.by()) || move.reply() != null || judgement == null
                || judgement.playedBest() == null || !LABELS.contains(judgement.label())
                || !MATE_EVENTS.contains(judgement.mateEvent())
                || judgement.lossPercentagePoints() == null || !Double.isFinite(judgement.lossPercentagePoints())
                || judgement.lossPercentagePoints() < 0 || judgement.lossPercentagePoints() > 100
                || !expected(judgement.whiteExpectedBefore()) || !expected(judgement.whiteExpectedAfter())
                || !score(judgement.scoreBefore())
                || !line(judgement.bestLine(), 1) || !line(judgement.answerLine(), 0)) {
            return false;
        }
        boolean finished = !step.position().hasLegalMove();
        if (finished ? judgement.scoreAfter() != null || !judgement.answerLine().isEmpty()
                : !score(judgement.scoreAfter()) || judgement.answerLine().isEmpty()) {
            return false;
        }
        GameReviews.JudgedMove review = judgement.review();
        if (review == null || !step.uci().equals(review.uci()) || !before.fen().equals(review.fenBefore())
                || !judgement.label().equals(review.label())) {
            return false;
        }
        try {
            return JSON.writeValueAsString(review).length() <= MAX_REVIEW_JSON;
        } catch (JacksonException exception) {
            return false;
        }
    }

    private static boolean validReply(SavedMove move) {
        SavedReply reply = move.reply();
        if (!"other".equals(move.by()) || move.judgement() != null || reply == null
                || !("masters".equals(reply.source()) || "stockfish".equals(reply.source()))
                || ("masters".equals(reply.source()) ? reply.games() == null || reply.games() < 0 : reply.games() != null)) {
            return false;
        }
        EvaluationResponse evaluation = reply.evaluation();
        return evaluation == null || (expected(evaluation.whiteExpected())
                && (evaluation.centipawns() == null || Math.abs(evaluation.centipawns()) <= 100_000)
                && (evaluation.mate() == null || Math.abs(evaluation.mate()) <= 1_000)
                && !(evaluation.centipawns() != null && evaluation.mate() != null));
    }

    private static boolean expected(Integer value) {
        return value != null && value >= 0 && value <= 2_000;
    }

    private static boolean score(ScoreResponse score) {
        return score != null && (score.centipawns() == null) != (score.mate() == null)
                && (score.centipawns() == null || Math.abs(score.centipawns()) <= 100_000)
                && (score.mate() == null || Math.abs(score.mate()) <= 1_000);
    }

    private static boolean line(List<String> line, int minimum) {
        return line != null && line.size() >= minimum && line.size() <= MAX_LINE
                && line.stream().allMatch(move -> move != null && move.matches("[a-h][1-8][a-h][1-8][qrbn]?"));
    }

    /**
     * A stored playthrough with its moves rebuilt from the start position; empty if it no longer
     * replays or holds a value the response cannot carry.
     */
    static Optional<OpenedResponse> opened(SavedPlaythroughs.Saved saved) {
        try {
            return replayed(saved);
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    private static Optional<OpenedResponse> replayed(SavedPlaythroughs.Saved saved) {
        List<SavedMove> moves;
        try {
            moves = JSON.readValue(saved.movesJson(), MOVES);
        } catch (JacksonException exception) {
            return Optional.empty();
        }
        Optional<ExplorerPosition> start = ExplorerPosition.parse(saved.summary().startFen());
        if (start.isEmpty()) {
            return Optional.empty();
        }
        ExplorerPosition position = start.get();
        var opened = new ArrayList<OpenedMove>(moves.size());
        for (SavedMove move : moves) {
            Optional<ExplorerLine> played = ExplorerLine.play(position, List.of(move.uci()));
            if (played.isEmpty()) {
                return Optional.empty();
            }
            ExplorerLine.Step step = played.get().steps().getFirst();
            ExplorerPosition after = step.position();
            PlaythroughController.PlaythroughEnding ending = after.hasLegalMove()
                    ? PlaythroughController.PlaythroughEnding.NONE
                    : after.inCheck() ? PlaythroughController.PlaythroughEnding.CHECKMATE
                    : PlaythroughController.PlaythroughEnding.STALEMATE;
            JudgementResponse judgement = null;
            ReplyResponse reply = null;
            if (move.judgement() != null) {
                SavedJudgement stored = move.judgement();
                judgement = new JudgementResponse(
                        stored.playedBest(), PlaythroughController.MoveLabel.of(stored.label()),
                        PlaythroughController.MateEvent.of(stored.mateEvent()), stored.lossPercentagePoints(),
                        stored.whiteExpectedBefore(), stored.whiteExpectedAfter(), stored.scoreBefore(),
                        PlaythroughController.legalPrefix(position, stored.bestLine()), stored.scoreAfter(),
                        PlaythroughController.legalPrefix(after, stored.answerLine()), ending, stored.review());
            } else {
                SavedReply stored = move.reply();
                reply = new ReplyResponse(step.uci(), step.san(), after.fen(),
                        PlaythroughController.ReplySource.of(stored.source()), stored.games(), ending,
                        stored.evaluation());
            }
            opened.add(new OpenedMove(MoveResponse.from(step), MoveBy.of(move.by()), judgement, reply, move.theory(),
                    move.lichessFailed()));
            position = after;
        }
        return Optional.of(new OpenedResponse(SummaryResponse.from(saved.summary()), opened));
    }

    /** {@code title} is the opening's name or null; {@code moves} is the line on the board, in order. */
    public record SaveRequest(String title, String startFen, String ownerSide, List<SavedMove> moves) {}

    /**
     * One move of the line: {@code by} is "owner" with its {@code judgement}, or "other" with its
     * {@code reply}. Engine lines are UCI. {@code theory} and {@code lichessFailed} are the line's
     * state after the move.
     */
    public record SavedMove(
            String uci, String by, SavedJudgement judgement, SavedReply reply, Boolean theory, Boolean lichessFailed) {}

    public record SavedJudgement(
            Boolean playedBest,
            String label,
            String mateEvent,
            Double lossPercentagePoints,
            Integer whiteExpectedBefore,
            Integer whiteExpectedAfter,
            ScoreResponse scoreBefore,
            List<String> bestLine,
            ScoreResponse scoreAfter,
            List<String> answerLine,
            GameReviews.JudgedMove review) {}

    public record SavedReply(String source, Long games, EvaluationResponse evaluation) {}

    public record SavedResponse(long id) {}

    public record SummaryResponse(
            long id,
            @Nullable String title,
            String startFen,
            GameJson.PlayerColor ownerSide,
            int plies,
            int inaccuracies,
            int mistakes,
            int blunders,
            Instant savedAt) {

        static SummaryResponse from(SavedPlaythroughs.Summary summary) {
            return new SummaryResponse(summary.id(), summary.title(), summary.startFen(),
                    GameJson.PlayerColor.of(summary.ownerSide()),
                    summary.plies(), summary.inaccuracies(), summary.mistakes(), summary.blunders(), summary.savedAt());
        }
    }

    public record ListResponse(List<SummaryResponse> playthroughs) {}

    public record OpenedMove(
            MoveResponse move,
            MoveBy by,
            @Nullable JudgementResponse judgement,
            @Nullable ReplyResponse reply,
            boolean theory,
            boolean lichessFailed) {}

    public record OpenedResponse(SummaryResponse playthrough, List<OpenedMove> moves) {}

    /** Who played a move of a saved line, written in lower case. */
    public enum MoveBy {
        OWNER,
        OTHER;

        /** {@code json} as written; an unknown value is refused. */
        static MoveBy of(String json) {
            MoveBy value = valueOf(json.toUpperCase(Locale.ROOT));
            if (!value.json().equals(json)) {
                throw new IllegalArgumentException("Not written as " + json);
            }
            return value;
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
