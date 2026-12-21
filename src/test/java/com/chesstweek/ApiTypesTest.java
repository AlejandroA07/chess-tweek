package com.chesstweek;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The frontend compiles against {@code frontend/src/shared/api/apiTypes.ts}, which Maven's
 * typescript-generator writes from the response records into {@code target/api-types} while
 * compiling (spec 5.4). A response change fails here until the committed copy is regenerated.
 */
class ApiTypesTest {

    @Test
    void theFrontendCompilesAgainstTheCurrentResponseTypes() throws IOException {
        String generated = Files.readString(Path.of("target/api-types/apiTypes.ts"));
        String committed = Files.readString(Path.of("frontend/src/shared/api/apiTypes.ts"));

        assertThat(committed)
                .as("frontend/src/shared/api/apiTypes.ts is out of date: run pnpm api:types")
                .isEqualTo(generated);
    }
}
