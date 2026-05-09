package store

import (
	"context"
	"database/sql"
	"testing"

	_ "github.com/mattn/go-sqlite3"
)

var testCtx = context.Background()

const testSchema = `
CREATE TABLE rooms (
   id         TEXT PRIMARY KEY,
   server_id  INTEGER NOT NULL DEFAULT 1,
   name       TEXT NOT NULL,
   type       TEXT NOT NULL DEFAULT 'voice',
   position   INTEGER NOT NULL DEFAULT 0,
   audio_quality TEXT NOT NULL DEFAULT '',
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE room_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO room_seq (id, value) VALUES (1, 0);

CREATE TABLE users (
   id            TEXT PRIMARY KEY,
   server_id     INTEGER NOT NULL DEFAULT 1,
   username      TEXT UNIQUE NOT NULL COLLATE NOCASE,
   password_hash TEXT NOT NULL,
   created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   last_seen_at  DATETIME,
   avatar_path   TEXT,
   nameplate     TEXT
);
CREATE TABLE user_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO user_seq (id, value) VALUES (1, 0);

CREATE TABLE sessions (
   token      TEXT PRIMARY KEY,
   server_id  INTEGER NOT NULL DEFAULT 1,
   user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   expires_at DATETIME NOT NULL
);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE messages (
   id         TEXT PRIMARY KEY,
   server_id  INTEGER NOT NULL DEFAULT 1,
   room_id    TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   content    TEXT NOT NULL,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_messages_room_created ON messages(room_id, created_at);
CREATE TABLE message_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO message_seq (id, value) VALUES (1, 0);

CREATE TABLE message_attachment_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO message_attachment_seq (id, value) VALUES (1, 0);

CREATE TABLE message_attachments (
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

CREATE TABLE read_positions (
   user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   room_id          TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   server_id        INTEGER NOT NULL DEFAULT 1,
   last_read_msg_id TEXT NOT NULL,
   last_read_seq    INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY (server_id, user_id, room_id)
);

CREATE TABLE mentions (
   message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
   user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   server_id   INTEGER NOT NULL DEFAULT 1,
   message_seq INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY (message_id, user_id)
);
CREATE INDEX idx_mentions_user_room ON mentions(user_id, room_id);

CREATE TABLE conversation_members (
   room_id    TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   server_id  INTEGER NOT NULL DEFAULT 1,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   PRIMARY KEY (room_id, user_id)
);
CREATE INDEX idx_conversation_members_user ON conversation_members(user_id);

CREATE TABLE role_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO role_seq (id, value) VALUES (1, 0);

CREATE TABLE roles (
   id                          TEXT PRIMARY KEY,
   server_id                   INTEGER NOT NULL DEFAULT 1,
   name                        TEXT NOT NULL,
   color                       TEXT NOT NULL DEFAULT '',
   icon                        TEXT NOT NULL DEFAULT '',
   position                    INTEGER NOT NULL DEFAULT 0,
   display_separately          INTEGER NOT NULL DEFAULT 0,
   mentionable                 INTEGER NOT NULL DEFAULT 0,
   is_system                   INTEGER NOT NULL DEFAULT 0,
   is_everyone                 INTEGER NOT NULL DEFAULT 0,
   perm_manage_channels        INTEGER NOT NULL DEFAULT 0,
   perm_manage_server_settings INTEGER NOT NULL DEFAULT 0,
   perm_manage_roles           INTEGER NOT NULL DEFAULT 0,
   perm_manage_messages        INTEGER NOT NULL DEFAULT 0,
   perm_manage_emojis          INTEGER NOT NULL DEFAULT 0,
   created_at                  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE role_members (
   role_id   TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
   user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   server_id INTEGER NOT NULL DEFAULT 1,
   PRIMARY KEY (role_id, user_id)
);
CREATE INDEX idx_role_members_user_id ON role_members(user_id);
CREATE INDEX idx_roles_position ON roles(position);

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

CREATE TABLE category_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO category_seq (id, value) VALUES (1, 0);

CREATE TABLE categories (
   id         TEXT PRIMARY KEY,
   server_id  INTEGER NOT NULL DEFAULT 1,
   name       TEXT NOT NULL,
   position   INTEGER NOT NULL DEFAULT 0,
   is_system  INTEGER NOT NULL DEFAULT 0,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE rooms ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;

CREATE TABLE server_settings (
   id                 INTEGER PRIMARY KEY CHECK (id = 1),
   server_id          INTEGER NOT NULL DEFAULT 1,
   server_name        TEXT NOT NULL DEFAULT 'Blab',
   system_channel_id  TEXT NOT NULL DEFAULT '',
   server_banner_path TEXT NOT NULL DEFAULT '',
   server_icon_path   TEXT NOT NULL DEFAULT ''
);
INSERT INTO server_settings (id, server_id) VALUES (1, 1);
`

func setupTestDB(t *testing.T) *DB {
	t.Helper()
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}
	if _, err := db.Exec(testSchema); err != nil {
		db.Close()
		t.Fatalf("create schema: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return NewSQLiteDB(db)
}
