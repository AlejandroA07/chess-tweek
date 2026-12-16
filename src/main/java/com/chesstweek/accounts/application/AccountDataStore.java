package com.chesstweek.accounts.application;

import java.util.Map;

/** The account IDs this copy's data is stored under. */
public interface AccountDataStore {

    /** How many stored rows carry each account ID. */
    Map<String, Long> rowsByAccount();
}
