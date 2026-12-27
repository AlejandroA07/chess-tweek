-- The studies and repertoires the owner connects to an opening card (docs/specs/my-openings.md).
-- Only the owner connects them. Refreshing a study deletes its row and writes it again, so there is
-- no foreign key to the study: the app removes the connection when the owner removes the study.
CREATE TABLE training_opening_card_study (
    account_id TEXT NOT NULL,
    opening_key TEXT NOT NULL,
    study_id TEXT NOT NULL CHECK (length(study_id) = 8),
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (account_id, opening_key, study_id),
    FOREIGN KEY (account_id, opening_key)
        REFERENCES training_opening_card (account_id, opening_key) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE training_opening_card_repertoire (
    account_id TEXT NOT NULL,
    opening_key TEXT NOT NULL,
    repertoire_id INTEGER NOT NULL REFERENCES training_repertoire (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (account_id, opening_key, repertoire_id),
    FOREIGN KEY (account_id, opening_key)
        REFERENCES training_opening_card (account_id, opening_key) ON DELETE CASCADE
) WITHOUT ROWID;
