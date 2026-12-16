package com.chesstweek.web;

import java.nio.file.Path;
import java.security.SecureRandom;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;

/**
 * Loads this copy's install key and prints the start link once the app is ready. Only a running
 * web server needs them, so a context started without one creates no key.
 */
@Configuration
@ConditionalOnWebApplication
public class RequestGuardConfiguration {

    @Bean
    InstallKey installKey(@Value("${chess-tweek.install-key.path}") Path path) {
        return InstallKey.loadOrCreate(path, new SecureRandom());
    }

    @EventListener(ApplicationReadyEvent.class)
    void printStartLink(ApplicationReadyEvent event) {
        InstallKey key = event.getApplicationContext().getBean(InstallKey.class);
        // Standard output only: the start link is the browser's way in, so it is never logged to a file.
        System.out.println();
        System.out.println("Chess Tweek is ready. Open it with this link (keep it private):");
        int port = Integer.parseInt(event.getApplicationContext().getEnvironment()
                .getRequiredProperty("local.server.port"));
        System.out.println("  " + startLink(key, port));
        System.out.println();
    }

    static String startLink(InstallKey key, int port) {
        return "http://127.0.0.1:" + port + RequestGuardFilter.OPEN_PATH
                + "?" + RequestGuardFilter.KEY_PARAMETER + "=" + key.value();
    }
}
