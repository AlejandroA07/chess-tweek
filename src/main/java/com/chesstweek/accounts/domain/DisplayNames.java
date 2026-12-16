package com.chesstweek.accounts.domain;

/**
 * The rules for a profile's name: 1 to 40 characters after trimming surrounding spaces, and no
 * control characters, so it shows safely on every page.
 */
public final class DisplayNames {

    public static final int MAX_LENGTH = 40;

    private DisplayNames() {}

    /** Whether {@code name}, as entered, is acceptable once trimmed. */
    public static boolean isValid(String name) {
        if (name == null) {
            return false;
        }
        String trimmed = name.strip();
        int length = trimmed.codePointCount(0, trimmed.length());
        return length >= 1
                && length <= MAX_LENGTH
                && trimmed.codePoints().noneMatch(Character::isISOControl);
    }

    /** The name as stored: {@code name} without surrounding spaces. */
    public static String normalize(String name) {
        if (!isValid(name)) {
            throw new IllegalArgumentException("Invalid profile name");
        }
        return name.strip();
    }
}
