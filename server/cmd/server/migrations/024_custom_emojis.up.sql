ALTER TABLE roles ADD COLUMN perm_manage_emojis INTEGER NOT NULL DEFAULT 0;

UPDATE roles
SET perm_manage_emojis = 1
WHERE is_system = 1 AND is_everyone = 0;

CREATE TABLE emoji_seq (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO emoji_seq (id, value) VALUES (1, 0);

CREATE TABLE emojis (
    id         TEXT PRIMARY KEY,
    server_id  INTEGER NOT NULL DEFAULT 1,
    name       TEXT NOT NULL COLLATE NOCASE,
    image_path TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (server_id, name)
);
