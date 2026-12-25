package com.chesstweek.practice.application;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.random.RandomGenerator;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Plays a Guided Game with the engine and the Lichess explorer: each committed owner move is
 * judged with the playthrough's quick judgement before the game records it. The opponent plays
 * Stockfish's move at the game's rating, or, in a game against common replies, the move Lichess
 * Rapid players rated 1400-1999 played at the chosen rank, with Stockfish where none was played.
 * The engine is reached only through the game-review module's public interfaces, so the
 * game-review and training modules stay independent. Engine and Lichess work runs outside any
 * transaction; a stale or repeated request is refused by the game itself.
 */
@Component
public class GuidedGamePlay {

    private final GuidedGames games;
    private final MoveJudge judge;
    private final EnginePlayer player;
    private final GameReviews reviews;
    private final OpeningExplorer explorer;
    private final RandomGenerator random;

    @Autowired
    public GuidedGamePlay(
            GuidedGames games, MoveJudge judge, EnginePlayer player, GameReviews reviews, OpeningExplorer explorer) {
        this(games, judge, player, reviews, explorer, RandomGenerator.getDefault());
    }

    public GuidedGamePlay(GuidedGames games, MoveJudge judge, EnginePlayer player, GameReviews reviews,
            OpeningExplorer explorer, RandomGenerator random) {
        this.games = games;
        this.judge = judge;
        this.player = player;
        this.reviews = reviews;
        this.explorer = explorer;
        this.random = random;
    }

    /**
     * Starts a game in one of the owner's stored games after its first {@code ply} moves, with the
     * owner playing their own colour in it. Empty when the game is not the account's, {@code ply}
     * is past its end or more than {@link GuidedGames#MAX_OPENING_PLIES}, or the game has ended
     * there.
     */
    public Optional<GuidedGames.Game> startFromGame(
            String accountId, GameRef game, int ply, int rating, GuidedGames.Opponent opponent) {
        GameReviews.GameReview review = reviews.review(accountId, game, null).orElse(null);
        if (review == null || review.game() == null || ply < 0 || ply > review.plies().size()
                || ply > GuidedGames.MAX_OPENING_PLIES) {
            return Optional.empty();
        }
        GuidedGames.Side side = review.game().ownerColor() == CatalogGame.Color.WHITE
                ? GuidedGames.Side.WHITE : GuidedGames.Side.BLACK;
        List<String> before = review.plies().subList(0, ply).stream().map(GameReviews.Ply::uci).toList();
        try {
            return Optional.of(games.start(accountId, side, rating, review.initialFen(), before, opponent));
        } catch (IllegalArgumentException ended) {
            return Optional.empty();
        }
    }

    /**
     * Why the engine or Lichess could not do its part. The engine's constants are named as in
     * {@link MoveJudge.Status} and {@link EnginePlayer.Status}, so both map by name.
     */
    public enum Failure {
        NO_PROFILE,
        PROFILE_OUTDATED,
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        FAILED,
        /** Lichess asked for a pause before the common replies could be read. */
        LICHESS_RATE_LIMITED,
        /** Lichess refused the owner's connection, or could not be reached and nothing was cached. */
        LICHESS_UNAVAILABLE;

        public static Failure of(Enum<?> status) {
            return valueOf(status.name());
        }
    }

    /** Exactly one of the game's outcome, or the engine's or Lichess's failure before the game was asked. */
    public record Played(GuidedGames.Outcome outcome, Failure failure) {

        public Played {
            if ((outcome == null) == (failure == null)) {
                throw new IllegalArgumentException("Either an outcome or a failure");
            }
        }

        static Played failed(Failure failure) {
            return new Played(null, failure);
        }

        static Played game(GuidedGames.Outcome outcome) {
            return new Played(outcome, null);
        }
    }

    /** Judges the owner's move at {@code ply} and keeps it with the judgement. */
    public Played commit(
            String accountId, long gameId, int ply, GuidedGames.HelpLevel helpLevel,
            GuidedGames.Response response) {
        GuidedGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Played.game(GuidedGames.Outcome.NOT_FOUND);
        }
        if (game.phase() != GuidedGames.Phase.OWNER_TO_MOVE || game.ply() != ply) {
            return Played.game(GuidedGames.Outcome.STALE);
        }
        if (response == null || response.moveNotSure() || response.move() == null) {
            return Played.game(GuidedGames.Outcome.INVALID);
        }
        ExplorerPosition before = ExplorerPosition.parse(game.fen()).orElseThrow();
        ExplorerLine played = ExplorerLine.play(before, List.of(response.move())).orElse(null);
        if (played == null) {
            return Played.game(GuidedGames.Outcome.ILLEGAL_MOVE);
        }
        MoveJudge.Previous previous = game.previousFen() == null ? null
                : new MoveJudge.Previous(ExplorerPosition.parse(game.previousFen()).orElseThrow(), game.lastMove());
        MoveJudge.Result result = judge.judge(
                before, played.steps().getFirst().uci(), MoveJudge.Depth.QUICK, previous);
        if (result.status() != MoveJudge.Status.READY) {
            return Played.failed(Failure.of(result.status()));
        }
        GuidedGames.Review review = review(result.judgement(), before, played.end());
        if (review == null) {
            return Played.failed(Failure.FAILED);
        }
        return Played.game(games.propose(accountId, gameId, ply, helpLevel, response, review));
    }

    /**
     * Plays the opponent's move at {@code ply}: in a game against common replies, the move played
     * at the chosen rank in Lichess Rapid games rated 1400-1999, asked with the owner's
     * {@code accessToken}; otherwise, where no such games were played, or without a token because
     * Lichess is not connected, Stockfish's move at the game's rating (docs/specs/bot-games.md).
     * The owner's current {@code opponent} and Stockfish's {@code rating} are kept for the rest of
     * the game first; a null {@code opponent} keeps the game's own.
     */
    public Played reply(
            String accountId, long gameId, int ply, String accessToken, GuidedGames.Opponent opponent, int rating) {
        GuidedGames.Game game = games.game(accountId, gameId).orElse(null);
        if (game == null) {
            return Played.game(GuidedGames.Outcome.NOT_FOUND);
        }
        if (game.phase() != GuidedGames.Phase.ENGINE_TO_MOVE || game.ply() != ply) {
            return Played.game(GuidedGames.Outcome.STALE);
        }
        // A stale or repeated request changes nothing; a current one keeps the owner's choices first.
        if (opponent != null) {
            GuidedGames.Outcome set = games.setOpponent(accountId, gameId, opponent, rating);
            if (set != GuidedGames.Outcome.DONE) {
                return Played.game(set);
            }
            game = games.game(accountId, gameId).orElse(null);
            if (game == null) {
                return Played.game(GuidedGames.Outcome.NOT_FOUND);
            }
        }
        ExplorerPosition position = ExplorerPosition.parse(game.fen()).orElseThrow();
        if (accessToken != null && game.opponent().kind() == GuidedGames.Opponent.Kind.COMMON_REPLIES) {
            OpeningExplorer.Answer answer = explorer.lichess(
                    accessToken, position, GuidedGames.COMMON_REPLY_SPEEDS, GuidedGames.COMMON_REPLY_RATINGS);
            if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                return Played.failed(answer.status() == OpeningExplorer.Answer.Status.RATE_LIMITED
                        ? Failure.LICHESS_RATE_LIMITED : Failure.LICHESS_UNAVAILABLE);
            }
            List<OpeningExplorer.NextMove> replies = commonReplies(position, answer.statistics().moves());
            if (!replies.isEmpty()) {
                int rank = rank(game.opponent(), replies.size());
                OpeningExplorer.NextMove reply = replies.get(rank - 1);
                return Played.game(games.reply(accountId, gameId, ply, reply.uci(),
                        new GuidedGames.ReplyChoice(rank, replies.size(), games(reply))));
            }
        }
        EnginePlayer.Result result = player.move(position, game.rating());
        if (result.status() != EnginePlayer.Status.READY) {
            return Played.failed(Failure.of(result.status()));
        }
        return Played.game(games.reply(accountId, gameId, ply, result.move()));
    }

    /**
     * The replies Lichess listed that are legal here and were played at least once, the most
     * played first; at most {@link GuidedGames#MAX_REPLY_RANK}. Lichess output is untrusted.
     */
    static List<OpeningExplorer.NextMove> commonReplies(
            ExplorerPosition position, List<OpeningExplorer.NextMove> listed) {
        return listed.stream()
                .filter(move -> games(move) > 0 && ExplorerLine.play(position, List.of(move.uci())).isPresent())
                .sorted(Comparator.comparingLong(GuidedGamePlay::games).reversed())
                .limit(GuidedGames.MAX_REPLY_RANK)
                .toList();
    }

    /**
     * The rank to play among {@code listed} replies: the opponent's fixed rank, or one of its range
     * at random. A rank past the replies played here falls back to the least played of them.
     */
    int rank(GuidedGames.Opponent opponent, int listed) {
        int from = Math.min(opponent.rankFrom(), listed);
        int to = Math.min(opponent.rankTo(), listed);
        return from == to ? from : random.nextInt(from, to + 1);
    }

    private static long games(OpeningExplorer.NextMove move) {
        OpeningExplorer.Results results = move.results();
        return results.white() + results.draws() + results.black();
    }

    /**
     * The judgement as a review; engine output is untrusted, so each line keeps only its legal
     * prefix, at most {@link GuidedGames#MAX_LINE_MOVES} moves. Null when no usable line remains.
     * The second line is the search's next line, in engine order, that starts with another move
     * than the best line; empty when there is none.
     */
    static GuidedGames.Review review(MoveJudge.Judgement judgement, ExplorerPosition before, ExplorerPosition after) {
        List<String> bestLine = legalPrefix(before, judgement.bestLine());
        List<String> answerLine = legalPrefix(after, judgement.answerLine());
        if (bestLine.isEmpty() || answerLine.isEmpty() == after.hasLegalMove()) {
            return null;
        }
        List<String> secondLine = judgement.review().before().stream()
                .map(line -> legalPrefix(before, line.pv()))
                .filter(line -> !line.isEmpty() && !line.getFirst().equals(bestLine.getFirst()))
                .findFirst()
                .orElse(List.of());
        return new GuidedGames.Review(
                judgement.label().name().toLowerCase(Locale.ROOT),
                judgement.mateEvent().name().toLowerCase(Locale.ROOT),
                Math.max(0, Math.min(100, judgement.lossPercentagePoints())),
                judgement.whiteExpectedBefore(),
                judgement.whiteExpectedAfter(),
                bestLine,
                answerLine,
                secondLine,
                judgement.scoreAfter() == null ? null : judgement.scoreAfter().centipawns(),
                judgement.scoreAfter() == null ? null : judgement.scoreAfter().mate());
    }

    private static List<String> legalPrefix(ExplorerPosition start, List<String> line) {
        List<String> legal = new ArrayList<>();
        for (String move : line) {
            if (legal.size() == GuidedGames.MAX_LINE_MOVES) {
                break;
            }
            List<String> next = new ArrayList<>(legal);
            next.add(move);
            ExplorerLine played = ExplorerLine.play(start, next).orElse(null);
            if (played == null) {
                break;
            }
            legal.add(played.steps().getLast().uci());
        }
        return List.copyOf(legal);
    }
}
