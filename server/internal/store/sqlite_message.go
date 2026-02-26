package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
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
			 ORDER BY m.created_at DESC, m.rowid DESC
			 LIMIT ?`,
			roomID, limit,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.room_id = ?
			   AND (m.created_at < (SELECT created_at FROM messages WHERE id = ?)
			        OR (m.created_at = (SELECT created_at FROM messages WHERE id = ?)
			            AND m.rowid < (SELECT rowid FROM messages WHERE id = ?)))
			 ORDER BY m.created_at DESC, m.rowid DESC
			 LIMIT ?`,
			roomID, before, before, before, limit,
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

func (s *SQLiteMessageStore) Get(id string) (*model.Message, error) {
	msg := &model.Message{}
	err := s.db.QueryRow(
		`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
		 FROM messages m
		 JOIN users u ON u.id = m.user_id
		 WHERE m.id = ?`, id,
	).Scan(&msg.ID, &msg.RoomID, &msg.UserID, &msg.Username, &msg.Content, &msg.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get message: %w", err)
	}
	return msg, nil
}

func (s *SQLiteMessageStore) Delete(id string) error {
	res, err := s.db.Exec("DELETE FROM messages WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete message: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *SQLiteMessageStore) LatestIDs(roomIDs []string) (map[string]string, error) {
	if len(roomIDs) == 0 {
		return map[string]string{}, nil
	}

	placeholders := make([]string, len(roomIDs))
	args := make([]interface{}, len(roomIDs))
	for i, id := range roomIDs {
		placeholders[i] = "?"
		args[i] = id
	}

	query := fmt.Sprintf(
		`SELECT room_id, id FROM messages
		 WHERE rowid IN (
		   SELECT MAX(rowid) FROM messages WHERE room_id IN (%s) GROUP BY room_id
		 )`,
		strings.Join(placeholders, ","),
	)

	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("query latest message IDs: %w", err)
	}
	defer rows.Close()

	result := map[string]string{}
	for rows.Next() {
		var roomID, msgID string
		if err := rows.Scan(&roomID, &msgID); err != nil {
			return nil, fmt.Errorf("scan latest message ID: %w", err)
		}
		result[roomID] = msgID
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate latest message IDs: %w", err)
	}
	return result, nil
}
