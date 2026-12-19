package com.chesstweek.gamereview.internal.engine;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.chesstweek.accounts.api.StockfishChoice;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(StockfishProperties.class)
class StockfishConfiguration {

    @Bean
    StockfishLocator stockfishLocator(StockfishProperties properties, StockfishChoice choice) {
        return StockfishLocator.onThisMac(choice::chosen, properties.path(), System.getenv("PATH"));
    }

    @Bean
    EngineProcessLauncher engineProcessLauncher() {
        return new NativeEngineProcessLauncher();
    }
}
