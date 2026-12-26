package com.chesstweek.games.infrastructure;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/** The bundled engine is the published build, unchanged; its README says where it comes from. */
class BrowserEngineFilesTest {

    @ParameterizedTest
    @CsvSource({
        "stockfish-19-lite-single.js, 2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c",
        "stockfish-19-lite-single.wasm, ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de",
    })
    void isThePublishedFile(String name, String checksum) throws Exception {
        Path folder = Path.of("frontend/public/engine");
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(folder.resolve(name)));

        assertThat(HexFormat.of().formatHex(digest)).isEqualTo(checksum);
        assertThat(Files.readString(folder.resolve("README.md"))).contains(checksum + "  " + name);
    }
}
