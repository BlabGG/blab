package store

import (
	"database/sql"
	"fmt"
	"time"

	"banter/server/internal/model"
)

type SQLiteMessageStore struct {
	db *sql.DB
}

func NewSQLiteMessageStore(db *sql.DB) *SQLiteMessageStore {
	return &SQLiteMessageStore{db: db}
}

func (s *SQLiteMessageStore) Create(roomID, userID, content string) (*model.Message, error) {
	var seq int
	err := s.db.QueryRow("UPDATE message_seq SET value = value + 1 WHERE id = 1 RETURNING value").Scan(&seq)
	if err != nil {
		return nil, fmt.Errorf("increment message sequence: %w", err)
	}

	id := fmt.Sprintf("msg_%d", seq)
	now := time.Now()

	_, err = s.db.Exec(
		"INSERT INTO messages (id, room_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)",
		id, roomID, userID, content, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert message: %w", err)
	}

	var username string
	err = s.db.QueryRow("SELECT username FROM users WHERE id = ?", userID).Scan(&username)
	if err != nil {
		return nil, fmt.Errorf("get username: %w", err)
	}

	return &model.Message{
		ID:        id,
		RoomID:    roomID,
		UserID:    userID,
		Username:  username,
		Content:   content,
		CreatedAt: now,
	}, nil
}

func (s *SQLiteMessageStore) List(roomID string, before string, limit int) ([]*model.Message, error) {
	var rows *sql.Rows
	var err error

	if before == "" {
		rows, err = s.db.Query(
			`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.room_id = ?
			 ORDER BY m.created_at DESC
			 LIMIT ?`,
			roomID, limit,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.room_id = ? AND m.created_at < (SELECT created_at FROM messages WHERE id = ?)
			 ORDER BY m.created_at DESC
			 LIMIT ?`,
			roomID, before, limit,
		)
	}
	if err != nil {
		return nil, fmt.Errorf("query messages: %w", err)
	}
	defer rows.Close()

	var messages []*model.Message
	for rows.Next() {
		msg := &model.Message{}
		if err := rows.Scan(&msg.ID, &msg.RoomID, &msg.UserID, &msg.Username, &msg.Content, &msg.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan message: %w", err)
		}
		messages = append(messages, msg)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate messages: %w", err)
	}
	if messages == nil {
		messages = []*model.Message{}
	}
	return messages, nil
}
