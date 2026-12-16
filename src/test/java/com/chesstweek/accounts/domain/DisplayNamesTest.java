package com.chesstweek.accounts.domain;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DisplayNamesTest {

    @Test
    void acceptsANameAndStoresItWithoutSurroundingSpaces() {
        assertThat(DisplayNames.isValid("  Manuel  ")).isTrue();
        assertThat(DisplayNames.normalize("  Manuel  ")).isEqualTo("Manuel");
    }

    @Test
    void countsCharactersNotUnits() {
        assertThat(DisplayNames.isValid("é".repeat(40))).isTrue();
        assertThat(DisplayNames.isValid("😀".repeat(40))).isTrue();
        assertThat(DisplayNames.isValid("a".repeat(41))).isFalse();
    }

    @Test
    void refusesEmptyBlankControlAndMissingNames() {
        assertThat(DisplayNames.isValid("")).isFalse();
        assertThat(DisplayNames.isValid("   ")).isFalse();
        assertThat(DisplayNames.isValid("Line\nbreak")).isFalse();
        assertThat(DisplayNames.isValid("tab\there")).isFalse();
        assertThat(DisplayNames.isValid(null)).isFalse();
        assertThatThrownBy(() -> DisplayNames.normalize(" ")).isInstanceOf(IllegalArgumentException.class);
    }
}
