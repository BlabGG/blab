package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type messageStore struct {
	d          *DB
	resolveURL func(string) string
}

func NewMessageStore(d *DB, resolveURL ...func(string) string) MessageStore {
	fn := func(key string) string { return key }
	if len(resolveURL) > 0 && resolveURL[0] != nil {
		fn = resolveURL[0]
	}
	return &messageStore{d: d, resolveURL: fn}
}

func (s *messageStore) Create(ctx context.Context, roomID, userID, content string) (*model.Message, error) {
	return s.CreateWithAttachments(ctx, roomID, userID, content, nil)
}

func (s *messageStore) CreateWithAttachments(ctx context.Context, roomID, userID, content string, attachments []model.MessageAttachmentInput) (*model.Message, error) {
	tx, err := s.d.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin message tx: %w", err)
	}
	committed := false
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()

	id, err := s.d.nextID(ctx, tx, "message_seq", "msg")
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
	res, err := tx.ExecContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("insert message: %w", err)
	}
	finalID := s.d.idFromResult(res, id)

	filt, uArgs := s.d.serverFilter()
	uArgs = append(uArgs, userID)
	var username string
	err = tx.QueryRowContext(ctx, "SELECT username FROM users WHERE "+filt+"id = ?", uArgs...).Scan(&username)
	if err != nil {
		return nil, fmt.Errorf("get username: %w", err)
	}

	msg := &model.Message{
		ID: finalID, RoomID: roomID, UserID: userID,
		Username: username, Content: content, CreatedAt: now,
	}

	for _, input := range attachments {
		attachmentID, err := s.d.nextID(ctx, tx, "message_attachment_seq", "att")
		if err != nil {
			return nil, fmt.Errorf("next message attachment id: %w", err)
		}
		createdAt := time.Now()
		var attachQuery string
		var attachArgs []interface{}
		if s.d.multi() {
			attachQuery = `INSERT INTO message_attachments
				(server_id, message_id, room_id, uploader_id, file_name, content_type, size_bytes, kind, storage_key, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			attachArgs = []interface{}{s.d.ServerID, finalID, roomID, userID, input.FileName, input.ContentType, input.SizeBytes, input.Kind, input.StorageKey, createdAt}
		} else {
			attachQuery = `INSERT INTO message_attachments
				(id, server_id, message_id, room_id, uploader_id, file_name, content_type, size_bytes, kind, storage_key, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			attachArgs = []interface{}{attachmentID, s.d.ServerID, finalID, roomID, userID, input.FileName, input.ContentType, input.SizeBytes, input.Kind, input.StorageKey, createdAt}
		}
		res, err := tx.ExecContext(ctx, attachQuery, attachArgs...)
		if err != nil {
			return nil, fmt.Errorf("insert message attachment: %w", err)
		}
		finalAttachmentID := s.d.idFromResult(res, attachmentID)
		msg.Attachments = append(msg.Attachments, model.MessageAttachment{
			ID:          finalAttachmentID,
			MessageID:   finalID,
			FileName:    input.FileName,
			ContentType: input.ContentType,
			SizeBytes:   input.SizeBytes,
			Kind:        input.Kind,
			StorageKey:  input.StorageKey,
			URL:         s.attachmentURL(input.StorageKey),
			CreatedAt:   createdAt,
		})
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit message tx: %w", err)
	}
	committed = true

	return msg, nil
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
	if err := s.hydrateAttachments(ctx, messages); err != nil {
		return nil, err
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
	if err := s.hydrateAttachments(ctx, []*model.Message{msg}); err != nil {
		return nil, err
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

func (s *messageStore) attachmentURL(storageKey string) string {
	if storageKey == "" {
		return ""
	}
	return s.resolveURL(storageKey)
}

func (s *messageStore) hydrateAttachments(ctx context.Context, messages []*model.Message) error {
	if len(messages) == 0 {
		return nil
	}

	placeholders := make([]string, len(messages))
	args := []interface{}{s.d.ServerID}
	byID := make(map[string]*model.Message, len(messages))
	for i, msg := range messages {
		placeholders[i] = "?"
		args = append(args, msg.ID)
		byID[msg.ID] = msg
	}

	rows, err := s.d.QueryContext(ctx,
		fmt.Sprintf(`SELECT id, message_id, file_name, content_type, size_bytes, kind, storage_key, created_at
			FROM message_attachments
			WHERE server_id = ? AND message_id IN (%s)
			ORDER BY created_at ASC, id ASC`, strings.Join(placeholders, ",")),
		args...,
	)
	if err != nil {
		return fmt.Errorf("query message attachments: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		attachment := model.MessageAttachment{}
		if err := rows.Scan(
			&attachment.ID,
			&attachment.MessageID,
			&attachment.FileName,
			&attachment.ContentType,
			&attachment.SizeBytes,
			&attachment.Kind,
			&attachment.StorageKey,
			&attachment.CreatedAt,
		); err != nil {
			return fmt.Errorf("scan message attachment: %w", err)
		}
		attachment.URL = s.attachmentURL(attachment.StorageKey)
		if msg := byID[attachment.MessageID]; msg != nil {
			msg.Attachments = append(msg.Attachments, attachment)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate message attachments: %w", err)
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
