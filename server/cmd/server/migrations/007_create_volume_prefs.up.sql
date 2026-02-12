CREATE TABLE IF NOT EXISTS volume_prefs (
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_username TEXT NOT NULL,
    volume          INTEGER NOT NULL DEFAULT 100,
    PRIMARY KEY (user_id, target_username)
);
