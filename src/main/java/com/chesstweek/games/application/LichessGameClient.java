package com.chesstweek.games.application;

import java.time.Instant;

public interface LichessGameClient {

    GameExportBatch fetch(String accessToken, String username, int count, Instant before);
}
