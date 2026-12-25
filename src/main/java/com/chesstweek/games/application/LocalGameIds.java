package com.chesstweek.games.application;

import java.security.SecureRandom;
import java.util.stream.Collectors;

/** IDs for games stored here rather than on a chess site: 16 random lowercase letters and digits. */
final class LocalGameIds {

    private static final String SYMBOLS = "abcdefghijklmnopqrstuvwxyz0123456789";
    private static final int LENGTH = 16;

    private final SecureRandom random = new SecureRandom();

    String next() {
        return random.ints(LENGTH, 0, SYMBOLS.length())
                .mapToObj(index -> String.valueOf(SYMBOLS.charAt(index)))
                .collect(Collectors.joining());
    }
}
