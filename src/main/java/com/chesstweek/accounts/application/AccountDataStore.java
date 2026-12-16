package com.chesstweek.accounts.application;

import java.util.Set;

/** The account IDs this copy's data is stored under. */
public interface AccountDataStore {

    /** Every distinct account ID any stored row carries. */
    Set<String> accountIds();
}
