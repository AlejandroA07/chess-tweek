package com.chesstweek.openings.application;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.openings.api.OpeningStudies.AddResult;
import com.chesstweek.openings.api.OpeningStudies;
import com.chesstweek.openings.application.StudyStore;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.PgnGames;

import static org.assertj.core.api.Assertions.assertThat;

class OpeningStudyServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");
    /** 1. d4 d5 2. Bf4. */
    private static final ExplorerPosition AFTER_BF4 = ExplorerPosition.parse(
            "rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2").orElseThrow();
    /** 1. d4 d5 2. Bf4 Nf6 3. e3: the end of chapter 1 and the start of chapter 2. */
    private static final ExplorerPosition AFTER_E3 = ExplorerPosition.parse(
            "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3").orElseThrow();

    private final FakeSources sources = new FakeSources();

    @Test
    void addsAStudyAndFindsItsChaptersAtThePositionsTheyCover(@TempDir Path directory) {
        try (var application = start(directory)) {
            var service = service(application);

            AddResult added = service.add("owner", "AbCd1234");

            assertThat(added.status()).isEqualTo(AddResult.Status.ADDED);
            assertThat(added.study().name()).isEqualTo("London notes");
            assertThat(added.study().author()).isEqualTo("SomeAuthor");
            assertThat(added.study().chapters()).isEqualTo(2);
            assertThat(service.studies("owner")).extracting(OpeningStudies.Study::id).containsExactly("AbCd1234");
            assertThat(service.studies("someone-else")).isEmpty();

            List<OpeningStudies.Match> atBf4 = service.at("owner", AFTER_BF4).chapters();
            assertThat(atBf4).singleElement().satisfies(match -> {
                assertThat(match.chapterName()).isEqualTo("Setup");
                assertThat(match.main().ply()).isEqualTo(3);
                assertThat(match.main().comment()).isEqualTo("The London bishop.");
                assertThat(match.main().nextSan()).containsExactly("Nf6", "e3");
                assertThat(match.sideLines()).isEmpty();
            });
            assertThat(service.at("owner", AFTER_E3).chapters()).extracting(OpeningStudies.Match::chapterName)
                    .containsExactly("Setup", "Black plays c5");
            assertThat(service.at("someone-else", AFTER_BF4).chapters()).isEmpty();

            OpeningStudies.Chapter chapter = service.chapter("owner", "AbCd1234", 1, 0).orElseThrow();
            assertThat(chapter.startFen()).isEqualTo(AFTER_E3.fen());
            assertThat(chapter.moves()).extracting(OpeningStudies.ChapterMove::san).containsExactly("c5", "c3", "Nc6");
            assertThat(sources.calls).containsExactly("study AbCd1234");
        }
    }

    @Test
    void findsSideLinesFromThePositionTheyLeaveAndStepsThroughThemFromTheStart(@TempDir Path directory) {
        sources.pgn = """
                [StudyName "Side lines"]
                [ChapterName "One"]

                { Hello. } 1. d4 d5 { Main. } 2. Bf4 ( 2. c4 { Gambit. } e6 ( 2... c6 { Slav. } 3. Nf3 ) 3. Nc3 ) *
                """;
        try (var application = start(directory)) {
            var service = service(application);
            assertThat(service.add("owner", "AbCd1234").study().sideLines()).isEqualTo(2);

            // Before the side line leaves, only the main line is there.
            assertThat(service.at("owner", after("d2d4")).chapters()).singleElement()
                    .satisfies(match -> assertThat(match.sideLineCount()).isZero());
            assertThat(service.at("owner", after("d2d4", "d7d5")).chapters()).singleElement().satisfies(match -> {
                assertThat(match.main().comment()).isEqualTo("Main.");
                assertThat(match.sideLineCount()).isEqualTo(1);
                assertThat(match.sideLines()).containsExactly(new OpeningStudies.SideLineAt(
                        1, 2, "c4", new OpeningStudies.LineAt(2, null, List.of("c4", "e6", "Nc3"))));
            });
            // Where the inner side line leaves, both side lines are there and the main line is not.
            assertThat(service.at("owner", after("d2d4", "d7d5", "c2c4")).chapters()).singleElement().satisfies(match -> {
                assertThat(match.main()).isNull();
                assertThat(match.sideLines()).containsExactly(
                        new OpeningStudies.SideLineAt(1, 2, "c4", new OpeningStudies.LineAt(3, "Gambit.", List.of("e6", "Nc3"))),
                        new OpeningStudies.SideLineAt(2, 3, "c6", new OpeningStudies.LineAt(3, null, List.of("c6", "Nf3"))));
            });
            assertThat(service.at("someone-else", after("d2d4", "d7d5", "c2c4")).chapters()).isEmpty();

            OpeningStudies.Chapter inner = service.chapter("owner", "AbCd1234", 0, 2).orElseThrow();
            assertThat(inner.branchPly()).isEqualTo(3);
            assertThat(inner.intro()).isEqualTo("Hello.");
            assertThat(inner.moves()).containsExactly(
                    new OpeningStudies.ChapterMove("d2d4", "d4", null), new OpeningStudies.ChapterMove("d7d5", "d5", "Main."),
                    new OpeningStudies.ChapterMove("c2c4", "c4", "Gambit."), new OpeningStudies.ChapterMove("c7c6", "c6", "Slav."),
                    new OpeningStudies.ChapterMove("g1f3", "Nf3", null));
            assertThat(service.chapter("owner", "AbCd1234", 0, 3)).isEmpty();
            assertThat(service.chapter("someone-else", "AbCd1234", 0, 2)).isEmpty();

            assertThat(service.remove("owner", "AbCd1234")).isTrue();
            var jdbc = application.getBean(JdbcTemplate.class);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_study_side_line", Integer.class)).isZero();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_study_side_position", Integer.class)).isZero();
        }
    }

    @Test
    void listsOnlySomeSideLinesAtOnePositionAndSaysHowManyThereAre(@TempDir Path directory) {
        sources.pgn = "1. e4 " + "( 1. d4 ) ".repeat(60) + "*";
        try (var application = start(directory)) {
            var service = service(application);
            service.add("owner", "AbCd1234");

            assertThat(service.at("owner", after("d2d4")).chapters()).singleElement().satisfies(match -> {
                assertThat(match.sideLines()).hasSize(OpeningStudies.MAX_SIDE_MATCHES);
                assertThat(match.sideLineCount()).isEqualTo(60);
            });
        }
    }

    @Test
    void listsMainLinesBeforeSideLinesAndCountsTheChaptersBeyondTheLimit(@TempDir Path directory) {
        String side = "[ChapterName \"Side\"]\n\n1. e4 ( 1. d4 ) *\n\n";
        sources.pgn = side.repeat(OpeningStudies.MAX_MATCHES + 4) + "[ChapterName \"Main\"]\n\n1. d4 *\n";
        try (var application = start(directory)) {
            var service = service(application);
            service.add("owner", "AbCd1234");

            OpeningStudies.Matches found = service.at("owner", after("d2d4"));
            assertThat(found.chapterCount()).isEqualTo(OpeningStudies.MAX_MATCHES + 5);
            assertThat(found.chapters()).hasSize(OpeningStudies.MAX_MATCHES);
            assertThat(found.chapters().getFirst().chapterName()).isEqualTo("Main");
            assertThat(found.chapters().get(1).main()).isNull();
        }
    }

    @Test
    void saysWhatWasLeftOutAndWhichStudiesPredateSideLines(@TempDir Path directory) {
        sources.pgn = "1. e4 " + "( 1. d4 ) ".repeat(OpeningStudies.MAX_SIDE_LINES + 7) + "*";
        try (var application = start(directory)) {
            var service = service(application);
            assertThat(service.add("owner", "AbCd1234").study()).satisfies(study -> {
                assertThat(study.sideLines()).isEqualTo(OpeningStudies.MAX_SIDE_LINES);
                assertThat(study.sideLinesLeftOut()).isEqualTo(7);
            });

            // As V56 leaves a study saved before it.
            application.getBean(JdbcTemplate.class).update("UPDATE training_study SET side_line_count = NULL");
            assertThat(service.studies("owner")).singleElement().satisfies(study -> assertThat(study.sideLines()).isNull());
            sources.pgn = "1. e4 ( 1. d4 ) *";
            assertThat(service.add("owner", "AbCd1234").study()).satisfies(study -> {
                assertThat(study.sideLines()).isEqualTo(1);
                assertThat(study.sideLinesLeftOut()).isZero();
            });
        }
    }

    private static ExplorerPosition after(String... moves) {
        ExplorerPosition start = ExplorerPosition.parse(PgnGames.START_FEN).orElseThrow();
        return ExplorerLine.play(start, List.of(moves)).orElseThrow().steps().getLast().position();
    }

    @Test
    void refreshingReplacesTheStudyAndRemovingForgetsIt(@TempDir Path directory) {
        try (var application = start(directory)) {
            var service = service(application);
            service.add("owner", "AbCd1234");
            sources.pgn = """
                    [StudyName "London notes, revised"]
                    [ChapterName "Only chapter"]

                    1. d4 d5 *
                    """;

            assertThat(service.add("owner", "AbCd1234").study().chapters()).isEqualTo(1);
            assertThat(service.at("owner", AFTER_BF4).chapters()).isEmpty();
            assertThat(service.studies("owner")).singleElement()
                    .satisfies(study -> assertThat(study.name()).isEqualTo("London notes, revised"));

            assertThat(service.remove("owner", "AbCd1234")).isTrue();
            assertThat(service.remove("owner", "AbCd1234")).isFalse();
            assertThat(service.studies("owner")).isEmpty();
            assertThat(service.chapter("owner", "AbCd1234", 0, 0)).isEmpty();
        }
    }

    @Test
    void reportsEachDownloadProblemAndKeepsTheSavedCopy(@TempDir Path directory) {
        try (var application = start(directory)) {
            var service = service(application);
            service.add("owner", "AbCd1234");

            sources.failure = new SourceClientException(SourceClientException.Reason.REFUSED, null, null);
            assertThat(service.add("owner", "AbCd1234").status()).isEqualTo(AddResult.Status.NOT_SHAREABLE);
            sources.failure = new SourceClientException(SourceClientException.Reason.NOT_FOUND, null, null);
            assertThat(service.add("owner", "EfGh5678").status()).isEqualTo(AddResult.Status.NOT_FOUND);
            sources.failure = null;
            sources.pgn = "[Variant \"Chess960\"]\n\n1. e4 *";
            assertThat(service.add("owner", "EfGh5678").status()).isEqualTo(AddResult.Status.EMPTY);
            assertThat(service.add("owner", "../x/abc").status()).isEqualTo(AddResult.Status.NOT_FOUND);

            sources.failure = new SourceClientException(SourceClientException.Reason.RATE_LIMITED, 90L, null);
            AddResult limited = service.add("owner", "EfGh5678");
            assertThat(limited.status()).isEqualTo(AddResult.Status.RATE_LIMITED);
            assertThat(limited.retryAfterSeconds()).isEqualTo(90L);
            sources.failure = null;
            int before = sources.calls.size();
            assertThat(service.add("owner", "EfGh5678").status()).isEqualTo(AddResult.Status.RATE_LIMITED);
            assertThat(sources.calls).hasSize(before);

            assertThat(service.at("owner", AFTER_BF4).chapters()).hasSize(1);
        }
    }

    @Test
    void refusesAStudyBeyondTheLimit(@TempDir Path directory) {
        try (var application = start(directory)) {
            var service = service(application);
            for (int i = 0; i < OpeningStudies.MAX_STUDIES; i++) {
                assertThat(service.add("owner", "Study%03d".formatted(i)).status()).isEqualTo(AddResult.Status.ADDED);
            }

            assertThat(service.add("owner", "OneMore1").status()).isEqualTo(AddResult.Status.TOO_MANY);
            assertThat(service.add("owner", "Study000").status()).isEqualTo(AddResult.Status.ADDED);
        }
    }

    @Test
    void shipsTheApprovedStarterList(@TempDir Path directory) {
        try (var application = start(directory)) {
            assertThat(service(application).starterStudies()).extracting(OpeningStudies.StarterStudy::id).containsExactly(
                    "KjivNw7F", "HM0m7zRB", "NboFy7hm", "K4oR74Te", "xIlJj2fw",
                    "8isfzJc8", "PDVt7Kbh", "JgYRYH3Q", "8Uztu7Xx");
        }
    }

    private OpeningStudyService service(ConfigurableApplicationContext application) {
        return new OpeningStudyService(sources, application.getBean(StudyStore.class), Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static ConfigurableApplicationContext start(Path directory) {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("chess-tweek.db")), "--logging.level.root=OFF");
    }
}
