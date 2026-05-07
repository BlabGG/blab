package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type messageStore struct{ d *DB }

func NewMessageStore(d *DB) MessageStore { return &messageStore{d: d} }

func (s *messageStore) Create(ctx context.Context, roomID, userID, content string) (*model.Message, error) {
	id, err := s.d.nextID(ctx, s.d, "message_seq", "msg")
	if err != nil {
		return nil, fmt.Errorf("next message id: %w", err)
	}
	now := time.Now()

	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO messages (server_id, room_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)"
		args = []interface{}{s.d.ServerID, roomID, userID, content, now}
	} else {
		query = "INSERT INTO messages (id, server_id, room_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?)"
		args = []interface{}{id, s.d.ServerID, roomID, userID, content, now}
	}
	res, err := s.d.ExecContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("insert message: %w", err)
	}
	finalID := s.d.idFromResult(res, id)

	filt, uArgs := s.d.serverFilter()
	uArgs = append(uArgs, userID)
	var username string
	err = s.d.QueryRowContext(ctx, "SELECT username FROM users WHERE "+filt+"id = ?", uArgs...).Scan(&username)
	if err != nil {
		return nil, fmt.Errorf("get username: %w", err)
	}

	return &model.Message{
		ID: finalID, RoomID: roomID, UserID: userID,
		Username: username, Content: content, CreatedAt: now,
	}, nil
}

func (s *messageStore) List(ctx context.Context, roomID string, before string, limit int) ([]*model.Message, error) {
	var rows *Rows
	var err error

	// SQLite uses rowid for tie-breaking, MySQL uses numeric id.
	outerTiebreaker := "m.rowid"
	innerTiebreaker := "rowid"
	if s.d.multi() {
		outerTiebreaker = "m.id"
		innerTiebreaker = "id"
	}

	filt, fArgs := s.d.serverFilterFor("m")
	if before == "" {
		args := append(fArgs, roomID, limit)
		rows, err = s.d.QueryContext(ctx,
			fmt.Sprintf(`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m JOIN users u ON u.id = m.user_id
			 WHERE %sm.room_id = ?
			 ORDER BY m.created_at DESC, %s DESC
			 LIMIT ?`, filt, outerTiebreaker),
			args...,
		)
	} else {
		args := append(fArgs, roomID, before, before, before, limit)
		rows, err = s.d.QueryContext(ctx,
			fmt.Sprintf(`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
			 FROM messages m JOIN users u ON u.id = m.user_id
			 WHERE %sm.room_id = ?
			   AND (m.created_at < (SELECT created_at FROM messages WHERE id = ?)
			        OR (m.created_at = (SELECT created_at FROM messages WHERE id = ?)
			            AND %s < (SELECT %s FROM messages WHERE id = ?)))
			 ORDER BY m.created_at DESC, %s DESC
			 LIMIT ?`, filt, outerTiebreaker, innerTiebreaker, outerTiebreaker),
			args...,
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

func (s *messageStore) Get(ctx context.Context, id string) (*model.Message, error) {
	msg := &model.Message{}
	filt, args := s.d.serverFilterFor("m")
	args = append(args, id)
	err := s.d.QueryRowContext(ctx,
		`SELECT m.id, m.room_id, m.user_id, u.username, m.content, m.created_at
		 FROM messages m JOIN users u ON u.id = m.user_id
		 WHERE `+filt+`m.id = ?`, args...,
	).Scan(&msg.ID, &msg.RoomID, &msg.UserID, &msg.Username, &msg.Content, &msg.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get message: %w", err)
	}
	return msg, nil
}

func (s *messageStore) Delete(ctx context.Context, id string) error {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	res, err := s.d.ExecContext(ctx, "DELETE FROM messages WHERE "+filt+"id = ?", args...)
	if err != nil {
		return fmt.Errorf("delete message: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *messageStore) LatestIDs(ctx context.Context, roomIDs []string) (map[string]string, error) {
	if len(roomIDs) == 0 {
		return map[string]string{}, nil
	}
	placeholders := make([]string, len(roomIDs))
	var args []interface{}

	if s.d.multi() {
		args = append(args, s.d.ServerID)
		for i, id := range roomIDs {
			placeholders[i] = "?"
			args = append(args, id)
		}
		query := fmt.Sprintf(
			`SELECT room_id, id FROM messages
			 WHERE server_id = ? AND id IN (
			   SELECT MAX(id) FROM messages WHERE server_id = %d AND room_id IN (%s) GROUP BY room_id
			 )`,
			s.d.ServerID, strings.Join(placeholders, ","),
		)
		rows, err := s.d.QueryContext(ctx, query, args...)
		if err != nil {
			return nil, fmt.Errorf("query latest message IDs: %w", err)
		}
		defer rows.Close()
		return scanLatestIDs(rows)
	}

	for i, id := range roomIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT room_id, id FROM messages
		 WHERE rowid IN (
		   SELECT MAX(rowid) FROM messages WHERE room_id IN (%s) GROUP BY room_id
		 )`,
		strings.Join(placeholders, ","),
	)
	rows, err := s.d.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query latest message IDs: %w", err)
	}
	defer rows.Close()
	return scanLatestIDs(rows)
}

func scanLatestIDs(rows rowScanner) (map[string]string, error) {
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
