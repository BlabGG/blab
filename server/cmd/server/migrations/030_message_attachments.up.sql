CREATE TABLE IF NOT EXISTS message_attachment_seq (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO message_attachment_seq (id, value) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS message_attachments (
    id           TEXT PRIMARY KEY,
    server_id    INTEGER NOT NULL DEFAULT 1,
    message_id   TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    room_id      TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    uploader_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_name    TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes   INTEGER NOT NULL,
    kind         TEXT NOT NULL,
    storage_key  TEXT NOT NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_message_attachments_message ON message_attachments(server_id, message_id);
CREATE INDEX idx_message_attachments_room ON message_attachments(server_id, room_id);
