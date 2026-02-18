CREATE TABLE IF NOT EXISTS categories (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    position    INTEGER NOT NULL DEFAULT 0,
    is_system   INTEGER NOT NULL DEFAULT 0,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS category_seq (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO category_seq (id, value) VALUES (1, 3) ON CONFLICT DO NOTHING;

INSERT INTO categories (id, name, position, is_system) VALUES
    ('cat_text',  'Text Channels',   0, 0),
    ('cat_voice', 'Voice Channels',  1, 0),
    ('cat_dm',    'Direct Messages', 2, 1);
