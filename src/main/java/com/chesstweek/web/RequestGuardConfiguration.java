package com.chesstweek.web;

import java.nio.file.Path;
import java.security.SecureRandom;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;

/** Loads this copy's install key and prints the start link once the app is ready. */
@Configuration
public class RequestGuardConfiguration {

    private static final Path INSTALL_KEY_PATH = Path.of("var/install.key");

    @Bean
    InstallKey installKey() {
        return InstallKey.loadOrCreate(INSTALL_KEY_PATH, new SecureRandom());
    }

    @EventListener(ApplicationReadyEvent.class)
    void printStartLink(ApplicationReadyEvent event) {
        InstallKey key = event.getApplicationContext().getBean(InstallKey.class);
        // Standard output only: the start link is the browser's way in, so it is never logged to a file.
        System.out.println();
        System.out.println("Chess Tweek is ready. Open it with this link (keep it private):");
        System.out.println("  " + startLink(key));
        System.out.println();
    }

    static String startLink(InstallKey key) {
        return LoopbackRequestPolicy.LOCAL_ORIGIN + RequestGuardFilter.OPEN_PATH
                + "?" + RequestGuardFilter.KEY_PARAMETER + "=" + key.value();
    }
}
