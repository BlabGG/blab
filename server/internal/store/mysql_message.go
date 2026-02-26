package store

import (
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLMessageStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLMessageStore(db *sql.DB, serverID int64) *MySQLMessageStore {
	return &MySQLMessageStore{db: db, serverID: serverID}
}

func (s *MySQLMessageStore) Create(roomID, userID, content string) (*model.Message, error) {
	now := time.Now()

	res, err := s.db.Exec(
		"INSERT INTO messages (server_id, room_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)",
		s.serverID, roomID, userID, content, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert message: %w", err)
	}

	autoID, _ := res.LastInsertId()
	id := strconv.FormatInt(autoID, 10)

	var username string
	err = s.db.QueryRow("SELECT username FROM users WHERE server_id = ? AND id = ?", s.serverID, userID).Scan(&username)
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

func (s *MySQLMessageStore) List(roomID string, before string, limit int) ([]*model.Message, error) {
	var rows *sql.Rows
	var err error

	if before == "" {
		rows, err = s.db.Query(
			`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.server_id = ? AND m.room_id = ?
			 ORDER BY m.created_at DESC, m.id DESC
			 LIMIT ?`,
			s.serverID, roomID, limit,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m
			 JOIN users u ON u.id = m.user_id
			 WHERE m.server_id = ? AND m.room_id = ?
			   AND (m.created_at < (SELECT created_at FROM messages WHERE id = ?)
			        OR (m.created_at = (SELECT created_at FROM messages WHERE id = ?)
			            AND m.id < (SELECT id FROM messages WHERE id = ?)))
			 ORDER BY m.created_at DESC, m.id DESC
			 LIMIT ?`,
			s.serverID, roomID, before, before, before, limit,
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

func (s *MySQLMessageStore) Get(id string) (*model.Message, error) {
	msg := &model.Message{}
	err := s.db.QueryRow(
		`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
		 FROM messages m
		 JOIN users u ON u.id = m.user_id
		 WHERE m.server_id = ? AND m.id = ?`, s.serverID, id,
	).Scan(&msg.ID, &msg.RoomID, &msg.UserID, &msg.Username, &msg.Content, &msg.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get message: %w", err)
	}
	return msg, nil
}

func (s *MySQLMessageStore) Delete(id string) error {
	res, err := s.db.Exec("DELETE FROM messages WHERE server_id = ? AND id = ?", s.serverID, id)
	if err != nil {
		return fmt.Errorf("delete message: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *MySQLMessageStore) LatestIDs(roomIDs []string) (map[string]string, error) {
	if len(roomIDs) == 0 {
		return map[string]string{}, nil
	}

	placeholders := make([]string, len(roomIDs))
	args := make([]interface{}, 0, len(roomIDs)+1)
	args = append(args, s.serverID)
	for i, id := range roomIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}

	query := fmt.Sprintf(
		`SELECT room_id, id FROM messages
		 WHERE server_id = ? AND id IN (
		   SELECT MAX(id) FROM messages WHERE server_id = %d AND room_id IN (%s) GROUP BY room_id
		 )`,
		s.serverID, strings.Join(placeholders, ","),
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
