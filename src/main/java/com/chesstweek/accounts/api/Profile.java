package com.chesstweek.accounts.api;

import java.time.Instant;

/**
 * The local profile: who uses this copy of the app (platform upgrade Part 2.1). Its {@code id}
 * is internal and never shown; {@code displayName} is the name asked for on first start.
 */
public record Profile(String id, String displayName, Instant createdAt) {}
