package com.chesstweek.games.web;

import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.jspecify.annotations.Nullable;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.BrowserEngine;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.TrainingRequests;

/** Lets an open page of the app run Stockfish for it (docs/specs/browser-stockfish.md). */
@RestController
public final class BrowserEngineController {

    private static final Pattern ID = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final BrowserEngine engine;

    BrowserEngineController(LichessSessionAuthorizer sessionAuthorizer, BrowserEngine engine) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.engine = engine;
    }

    /** Answers with the next commands, or after some seconds with none. */
    @PostMapping("/api/engine/browser/commands")
    public ResponseEntity<?> commands(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) CommandsRequest body) {
        boolean valid = body != null && isId(body.page()) && (body.task() == null || isId(body.task()));
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            BrowserEngine.Work work = engine.next(body.page(), body.task());
            return TrainingRequests.ok(new CommandsResponse(work.task(), work.commands(), work.replaced()));
        });
    }

    @PostMapping("/api/engine/browser/output")
    public ResponseEntity<?> output(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) OutputRequest body) {
        boolean valid = body != null && isId(body.page()) && isId(body.task()) && areLines(body.lines());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account ->
                engine.report(body.page(), body.task(), body.lines())
                        ? ResponseEntity.noContent().build()
                        : TrainingRequests.error(HttpStatus.CONFLICT, "engine_task_ended"));
    }

    private static boolean isId(String value) {
        return value != null && ID.matcher(value).matches();
    }

    /** Plain printable lines, as an engine prints them. */
    private static boolean areLines(List<String> lines) {
        return lines != null && !lines.isEmpty() && lines.size() <= BrowserEngine.MAX_LINES
                && lines.stream().allMatch(line -> line != null
                        && line.length() <= BrowserEngine.MAX_LINE_LENGTH
                        && line.chars().allMatch(character -> character >= ' ' && character <= '~'));
    }

    public record CommandsRequest(String page, @Nullable String task) {}

    public record OutputRequest(String page, String task, List<String> lines) {}

    public record CommandsResponse(@Nullable String task, List<String> commands, boolean replaced) {}
}
