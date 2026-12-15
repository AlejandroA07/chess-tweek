package com.chesstweek.practice.web;

import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import com.chesstweek.practice.api.GuidedGames;

/**
 * Reads Guided Game's routine response (the four steps, each text or Not sure, and a move or Not
 * sure) and its lowercase API values. Each returns null for a value whose shape is invalid, so the
 * endpoint can refuse it before any action.
 */
final class ThinkingRequests {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private ThinkingRequests() {}

    /** The routine response, or null when its shape is invalid. */
    static GuidedGames.Response response(
            Map<String, AnswerRequest> answerBodies, String move, Boolean moveNotSureFlag) {
        if (answerBodies == null || answerBodies.isEmpty()
                || answerBodies.size() > GuidedGames.Step.values().length) {
            return null;
        }
        Map<GuidedGames.Step, GuidedGames.Answer> answers =
                new EnumMap<>(GuidedGames.Step.class);
        for (Map.Entry<String, AnswerRequest> entry : answerBodies.entrySet()) {
            GuidedGames.Step step = parse(GuidedGames.Step.class, entry.getKey());
            AnswerRequest answer = entry.getValue();
            if (step == null || answer == null || (answer.text() != null
                    && answer.text().length() > GuidedGames.MAX_ANSWER_LENGTH * 2)) {
                return null;
            }
            answers.put(step, new GuidedGames.Answer(
                    answer.text(), Boolean.TRUE.equals(answer.notSure())));
        }
        boolean moveNotSure = Boolean.TRUE.equals(moveNotSureFlag);
        if (moveNotSure ? move != null : move == null || !UCI.matcher(move).matches()) {
            return null;
        }
        return new GuidedGames.Response(answers, move, moveNotSure);
    }

    /** A lowercase API value as its enum constant; null for anything else. */
    static <E extends Enum<E>> E parse(Class<E> type, String value) {
        if (value == null || value.length() > 32 || !value.equals(value.toLowerCase(Locale.ROOT))) {
            return null;
        }
        for (E constant : type.getEnumConstants()) {
            if (lower(constant).equals(value)) {
                return constant;
            }
        }
        return null;
    }

    static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    /** One step's answer as sent: text, or Not sure with optional text. */
    public record AnswerRequest(String text, Boolean notSure) {}
}
