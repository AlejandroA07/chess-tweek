package com.chesstweek.composition.web;

import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import com.chesstweek.training.ThinkingPractice;

/**
 * Reads the request bodies the Thinking Practice modes share: a routine response (the four steps,
 * each text or Not sure, and a move or Not sure) and the player's own comparison per step. Every
 * method returns null for a body whose shape is invalid, so the endpoint can refuse it before any
 * action.
 */
final class ThinkingRequests {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private ThinkingRequests() {}

    /** The routine response, or null when its shape is invalid. */
    static ThinkingPractice.Response response(
            Map<String, AnswerRequest> answerBodies, String move, Boolean moveNotSureFlag) {
        if (answerBodies == null || answerBodies.isEmpty()
                || answerBodies.size() > ThinkingPractice.Step.values().length) {
            return null;
        }
        Map<ThinkingPractice.Step, ThinkingPractice.Answer> answers =
                new EnumMap<>(ThinkingPractice.Step.class);
        for (Map.Entry<String, AnswerRequest> entry : answerBodies.entrySet()) {
            ThinkingPractice.Step step = parse(ThinkingPractice.Step.class, entry.getKey());
            AnswerRequest answer = entry.getValue();
            if (step == null || answer == null || (answer.text() != null
                    && answer.text().length() > ThinkingPractice.MAX_ANSWER_LENGTH * 2)) {
                return null;
            }
            answers.put(step, new ThinkingPractice.Answer(
                    answer.text(), Boolean.TRUE.equals(answer.notSure())));
        }
        boolean moveNotSure = Boolean.TRUE.equals(moveNotSureFlag);
        if (moveNotSure ? move != null : move == null || !UCI.matcher(move).matches()) {
            return null;
        }
        return new ThinkingPractice.Response(answers, move, moveNotSure);
    }

    /** The player's own comparison per step, or null when its shape is invalid. */
    static Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments(
            Map<String, String> bodies) {
        if (bodies == null || bodies.isEmpty()
                || bodies.size() > ThinkingPractice.Step.values().length) {
            return null;
        }
        Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments =
                new EnumMap<>(ThinkingPractice.Step.class);
        for (Map.Entry<String, String> entry : bodies.entrySet()) {
            ThinkingPractice.Step step = parse(ThinkingPractice.Step.class, entry.getKey());
            ThinkingPractice.SelfAssessment assessment =
                    parse(ThinkingPractice.SelfAssessment.class, entry.getValue());
            if (step == null || assessment == null) {
                return null;
            }
            assessments.put(step, assessment);
        }
        return assessments;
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
