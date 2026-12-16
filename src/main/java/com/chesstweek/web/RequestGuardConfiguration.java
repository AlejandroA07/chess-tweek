package com.chesstweek.web;

import java.nio.file.Path;
import java.security.SecureRandom;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Loads this copy's install key. Only a running web server needs it, so a context started without one creates no key. */
@Configuration
@ConditionalOnWebApplication
public class RequestGuardConfiguration {

    @Bean
    InstallKey installKey(@Value("${chess-tweek.install-key.path}") Path path) {
        return InstallKey.loadOrCreate(path, new SecureRandom());
    }
}
