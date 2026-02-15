package store

import (
	"database/sql"
	"testing"

	_ "github.com/mattn/go-sqlite3"
)

const testSchema = `
CREATE TABLE rooms (
   id         TEXT PRIMARY KEY,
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
   username      TEXT UNIQUE NOT NULL COLLATE NOCASE,
   password_hash TEXT NOT NULL,
   created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   last_seen_at  DATETIME,
   avatar_path   TEXT
);
CREATE TABLE user_seq (
   id    INTEGER PRIMARY KEY CHECK (id = 1),
   value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO user_seq (id, value) VALUES (1, 0);

CREATE TABLE sessions (
   token      TEXT PRIMARY KEY,
   user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   expires_at DATETIME NOT NULL
);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE messages (
   id         TEXT PRIMARY KEY,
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

CREATE TABLE read_positions (
   user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   room_id          TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   last_read_msg_id TEXT NOT NULL,
   last_read_seq    INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY (user_id, room_id)
);

CREATE TABLE mentions (
   message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
   user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   message_seq INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY (message_id, user_id)
);
CREATE INDEX idx_mentions_user_room ON mentions(user_id, room_id);

CREATE TABLE conversation_members (
   room_id    TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
   user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   PRIMARY KEY (room_id, user_id)
);
CREATE INDEX idx_conversation_members_user ON conversation_members(user_id);
`

func setupTestDB(t *testing.T) *sql.DB {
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
	return db
}
